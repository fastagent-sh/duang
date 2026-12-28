import { apiKey } from "@better-auth/api-key";
import type { ClientDiscovery } from "@better-auth/oauth-provider";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP, organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import {
  defaultStatements as accountStatements,
  adminAc,
  userAc,
} from "better-auth/plugins/admin/access";
import {
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";
import type { Database } from "../lib/database";
import { CLIENT_ADDRESS_HEADER } from "./client-address";
import { deviceAuthorizationPlugins } from "./devices/auth";
import type { KeyMaker } from "./devices/device";
import { issueDeviceKey } from "./devices/storage";
import { mcpAuthorization } from "./grants/auth";
import { TEAM_KEYS } from "./keys/configuration";
import { createTeamKey, isTeamKey, TEAM_KEY_LENGTH } from "./keys/format";
import { KEY_NAME_MAX } from "./keys/input";
import type { MailSender } from "./mail";
import { invitationMail, signInCodeMail } from "./mail-templates";
import { parseRole } from "./role";
import * as schema from "./schema";
import type { SignInMethods } from "./sign-in";

export interface AuthSettings {
  /** The origin that serves `/api/auth`; OAuth providers call back to it. */
  readonly baseURL: string;
  /** Where the console runs; links the server makes, such as an invitation's, are to it. */
  readonly appOrigin: string;
  /**
   * Other origins that run the console or pages of the same product, such as a marketing site that
   * shows who is signed in. Like `appOrigin`, each may call the server with a person's cookie and
   * send people back to itself after sign-in; no link is made to it.
   */
  readonly additionalOrigins?: readonly string[];
  /** The product name used in emails and Better Auth metadata; defaults to `duang`. */
  readonly productName?: string;
  readonly betterAuthSecret: string;
  /**
   * Whether people sign in with an email and a password. Accounts are never made by signing up:
   * an administrator makes them.
   */
  readonly passwordSignIn: boolean;
  /**
   * Whether the deployment has administrators, who make, reset, ban and remove accounts. They
   * administer accounts only: what happens in a team is still up to its roles.
   */
  readonly administration: boolean;
  readonly github?: OAuthApp;
  readonly google?: OAuthApp;
}

export interface OAuthApp {
  readonly clientId: string;
  readonly clientSecret: string;
}

/** Every origin that may call the server as the console: `appOrigin` first, then the others. */
export function consoleOrigins(
  settings: Pick<AuthSettings, "appOrigin" | "additionalOrigins">,
): string[] {
  return [
    ...new Set(
      [settings.appOrigin, ...(settings.additionalOrigins ?? [])].map(
        (origin) => new URL(origin).origin,
      ),
    ),
  ];
}

export function signInMethods(
  settings: AuthSettings,
  mail: MailSender | undefined,
): SignInMethods {
  const methods: SignInMethods = {
    emailCode: mail !== undefined,
    password: settings.passwordSignIn,
    github: settings.github !== undefined,
    google: settings.google !== undefined,
  };
  if (!Object.values(methods).some(Boolean))
    throw new Error("No way to sign in is configured");
  return methods;
}

const OTP_TTL_SECONDS = 300;
const OTP_MAX_ATTEMPTS = 3;
const INVITATION_TTL_SECONDS = 7 * 24 * 60 * 60;
// Better Auth's own defaults, written down because the API reports them as limit_reached.
const MEMBERSHIP_LIMIT = 100;
const INVITATION_LIMIT = 100;

export { TEAM_KEYS };

// How much of a key is kept in the clear to tell keys apart: the prefix and four random characters.
const KEY_START_LENGTH = 10;

// Team keys are managed through the organization's permissions, so the resource must exist for
// the plugin to grant it. Without it only owners could create keys.
const KEY_PERMISSIONS = {
  apiKey: ["create", "read", "update", "delete"],
} as const;
const ac = createAccessControl({ ...defaultStatements, ...KEY_PERMISSIONS });

/**
 * Plugins the deployment adds to Better Auth, such as one that reports sign-ins to a service it
 * uses. It is a function because Better Auth is made again for each transaction, and a plugin
 * holds what it was given: each is made for the Better Auth it is added to. They come after the
 * server's own, so they see what the server's plugins do. Their endpoints are not served: the
 * server serves only the paths it names.
 */
export type AuthPlugins = () => readonly BetterAuthPlugin[];

export interface AuthOptions {
  readonly onInvitationMailFailure?: () => void;
  readonly plugins?: AuthPlugins;
  /**
   * How an MCP client that names itself by a URL is found, made once for the server: it keeps
   * what it fetched, and how often it may fetch, across requests.
   */
  readonly clientDiscovery?: ClientDiscovery;
}

export function createAuth(
  settings: AuthSettings,
  database: Database,
  mail: MailSender | undefined,
  options: AuthOptions = {},
) {
  signInMethods(settings, mail);
  const social = {
    ...(settings.github === undefined ? {} : { github: settings.github }),
    ...(settings.google === undefined ? {} : { google: settings.google }),
  };
  const productName = settings.productName ?? "duang";
  return betterAuth({
    appName: productName,
    baseURL: settings.baseURL,
    secret: settings.betterAuthSecret,
    trustedOrigins: [
      ...new Set([
        new URL(settings.baseURL).origin,
        ...consoleOrigins(settings),
      ]),
    ],
    database: drizzleAdapter(database, {
      provider: "pg",
      schema,
      transaction: true,
    }),
    socialProviders: social,
    // Signing up is off: an account is made by an administrator, and only signing in with its
    // password is served.
    emailAndPassword: {
      enabled: settings.passwordSignIn,
      disableSignUp: true,
      requireEmailVerification: false,
    },
    // Tokens are a by-product of signing in; keep them unreadable at rest.
    account: { encryptOAuthTokens: true },
    // Revoking a session must apply on the next request, so every request reads the session
    // row instead of trusting a signed cookie.
    session: { cookieCache: { enabled: false } },
    // Better Auth only limits in production by default.
    rateLimit: {
      enabled: true,
      storage: "database",
      // Code entry is limited by address, since a device's codes are short enough to be guessed
      // by someone who is allowed to try often.
      customRules: {
        "/device/code": { window: 60, max: 10 },
        "/device": { window: 60, max: 30 },
        "/device/authorize": { window: 60, max: 10 },
        "/device/key": { window: 60, max: 30 },
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
      // Better Auth switches both checks off when NODE_ENV is "test"; the environment must
      // never be able to turn off protection against cross-site requests.
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    // Its logger prints driver errors, which carry row values such as email addresses.
    logger: { disabled: true },
    // Anything that is not a deliberate API error propagates to the app that hosts the server, which reports it
    // without detail. Otherwise the router prints it whole, and a failed query carries its
    // parameters: email addresses and hashed codes.
    // Where a person is sent when there is no one to send back an error to, as when a client's
    // address is not one it registered: a page of the console, never of the client.
    onAPIError: {
      throw: true,
      errorURL: new URL("/auth-error", settings.appOrigin).href,
    },
    databaseHooks: accountHooks,
    ...(settings.administration ? administrationHooks : {}),
    plugins: [
      ...(settings.administration
        ? [
            admin({
              ac: accounts,
              roles: { admin: administrator, user: userAc },
            }),
          ]
        : []),
      organization({
        ac,
        roles: {
          owner: ac.newRole({ ...ownerAc.statements, ...KEY_PERMISSIONS }),
          member: ac.newRole({ ...memberAc.statements, ...KEY_PERMISSIONS }),
        },
        membershipLimit: MEMBERSHIP_LIMIT,
        invitationLimit: INVITATION_LIMIT,
        invitationExpiresIn: INVITATION_TTL_SECONDS,
        // Accepting an invitation grants team access, so an unverified address cannot take it.
        requireEmailVerificationOnInvitation: true,
        // Without a mail sender the invitation is still made, and its link is passed on by
        // whoever invited.
        ...(mail === undefined
          ? {}
          : {
              async sendInvitationEmail({
                id,
                email,
                role,
                organization,
                inviter,
              }) {
                const link = new URL(`/invitations/${id}`, settings.appOrigin);
                const rendered = invitationMail({
                  productName,
                  teamName: organization.name,
                  inviterName: inviter.user.name || inviter.user.email,
                  email,
                  role: parseRole(role) ?? "member",
                  link: link.toString(),
                  expiresInDays: INVITATION_TTL_SECONDS / 86400,
                });
                try {
                  await mail.send({
                    to: email,
                    subject: rendered.subject,
                    text: rendered.text,
                    html: rendered.html,
                  });
                } catch (error) {
                  // Better Auth catches mail errors, but the API caller needs to know it can resend.
                  options.onInvitationMailFailure?.();
                  throw error;
                }
              },
            }),
      }),
      apiKey({
        configId: TEAM_KEYS,
        references: "organization",
        storage: "database",
        requireName: true,
        maximumNameLength: KEY_NAME_MAX,
        // Who created a key is an event, not data on the key.
        enableMetadata: false,
        // Keys carry the checksum format and nothing else may pass for one.
        customKeyGenerator: createTeamKey,
        customAPIKeyValidator: ({ key }) => isTeamKey(key),
        defaultKeyLength: TEAM_KEY_LENGTH,
        startingCharactersConfig: {
          shouldStore: true,
          charactersLength: KEY_START_LENGTH,
        },
        // Better Auth limits a key to ten requests a day unless told otherwise.
        rateLimit: { enabled: false },
      }),
      ...mcpAuthorization(settings, database, options.clientDiscovery),
      ...deviceAuthorizationPlugins(settings, database, (approval) =>
        issueDeviceKey(
          database,
          (db) => keyMaker(settings, db, mail, options),
          approval,
        ),
      ),
      ...(mail === undefined
        ? []
        : [
            emailOTP({
              storeOTP: "hashed",
              expiresIn: OTP_TTL_SECONDS,
              allowedAttempts: OTP_MAX_ATTEMPTS,
              async sendVerificationOTP({ email, otp, type }) {
                // Only sign-in codes can be redeemed: no other code endpoint is routed.
                if (type !== "sign-in") return;
                const rendered = signInCodeMail({
                  productName,
                  otp,
                  expiresInMinutes: OTP_TTL_SECONDS / 60,
                });
                await mail.send({
                  to: email,
                  subject: rendered.subject,
                  text: rendered.text,
                  html: rendered.html,
                });
              },
            }),
          ]),
      ...(options.plugins?.() ?? []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

// Named apart, with its type written out, so that making a key inside the auth that makes keys
// does not make the type of one depend on itself.
function keyMaker(
  settings: AuthSettings,
  database: Database,
  mail: MailSender | undefined,
  options: AuthOptions,
): KeyMaker {
  return createAuth(settings, database, mail, options);
}

// The admin plugin's own two roles, named so that a role it does not know cannot be given. An
// administrator administers accounts and never acts as someone else, whose teams they would
// then be in: that is a permission the role does not have, wherever its endpoints are served.
const accounts = createAccessControl(accountStatements);
const administrator = accounts.newRole({
  user: adminAc.statements.user.filter(
    (permission) => !permission.startsWith("impersonate"),
  ),
  session: adminAc.statements.session,
});

/**
 * What every new account is given. A name that was not given, as with a code sent to an address,
 * is what comes before the @ of the address, so that nobody is nameless in the pages that name
 * people. An administrator also vouches for the address of an account they make, which
 * invitations require.
 */
const accountHooks = {
  user: {
    create: {
      async before(user: Record<string, unknown>, context: unknown) {
        const given = typeof user.name === "string" ? user.name.trim() : "";
        const email = typeof user.email === "string" ? user.email : "";
        const named = {
          ...user,
          name: given !== "" ? given : email.split("@")[0] || email,
        };
        const vouched =
          (context as { path?: string } | null)?.path === "/admin/create-user";
        return { data: vouched ? { ...named, emailVerified: true } : named };
      },
    },
  },
};

/**
 * What the admin plugin leaves to the deployment: it checks only that a password is not too long,
 * while one too short must be refused here as everywhere else.
 */
const administrationHooks = {
  hooks: {
    before: createAuthMiddleware(async (context) => {
      if (context.path !== "/admin/create-user") return;
      const password: unknown = context.body?.password;
      if (
        typeof password === "string" &&
        password.length < context.context.password.config.minPasswordLength
      )
        throw APIError.from("BAD_REQUEST", {
          code: "PASSWORD_TOO_SHORT",
          message: "Password too short",
        });
    }),
  },
};

/**
 * Better Auth as this deployment is set up, on whatever database handle it is given: a transaction
 * when what is done must happen whole or not at all.
 */
export function authFactory(
  settings: AuthSettings,
  mail: MailSender | undefined,
  plugins?: AuthPlugins,
  clientDiscovery?: ClientDiscovery,
): (database: Database, options?: AuthOptions) => Auth {
  return (database, options) =>
    createAuth(settings, database, mail, {
      ...(plugins === undefined ? {} : { plugins }),
      ...(clientDiscovery === undefined ? {} : { clientDiscovery }),
      ...options,
    });
}
