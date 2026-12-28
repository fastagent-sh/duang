import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Slack: a team's Slack workspace through a bot or user token the team pastes: messages (post, update, schedule, delete), channels and their history, reactions, pins, users and user groups, files' records, reminders, search, and for Enterprise Grid the admin methods, through Slack's Web API. It acts as the token's bot or user, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Slack with a credential.
// Slack answers HTTP 200 whether a call worked or not: the body says `ok: false` with an `error`. A token it does not know or no longer honors (invalid_auth, token_revoked, token_expired, account_inactive, not_authed) is a refused credential; a scope the token lacks (missing_scope) is missing scopes; anything else (channel_not_found, not_in_channel, name_taken) is a rejection of the call. Slack takes the fields of a method as a form or as JSON; JSON is what is sent.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (at(response.body, "ok") === false) {
    const error = at(response.body, "error");
    if (error === "ratelimited") return "rate_limited";
    if (typeof error !== "string") return "provider_rejected";
    if (
      /^(invalid_auth|not_authed|token_revoked|token_expired|account_inactive|invalid_token)$/.test(
        error,
      )
    )
      return "credential_refused";
    if (error === "missing_scope") return "missing_scopes";
    return "provider_rejected";
  }
  return response.status === 403 ? "provider_rejected" : undefined;
};

export const slack: ProviderDefinition = {
  name: "slack",
  meta: {
    title: "Slack",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Slack: posting and reading messages, channels and history, reactions, pins, users and user groups, reminders and search.",
    homepage: "https://slack.com",
    documentation: "https://api.slack.com/methods",
    ask: [
      {
        say: "Post the deploy summary in #releases.",
        operation: "chat-post-message",
      },
      {
        say: "What was said in #support in the last hour?",
        operation: "conversations-history",
      },
      {
        say: "Add a :white_check_mark: reaction to that message.",
        operation: "reactions-add",
      },
    ],
    limits: [
      "It acts as the token's bot or user: a bot must be invited to a channel before it can read or post in it.",
      "A message posted is seen by the people in the channel at once; it can be deleted but not unseen.",
      "It cannot make or read tokens, the app's OAuth exchange or its credentials, or upload files, which take a multipart body.",
      "Which methods work depends on the scopes the token was given.",
    ],
    keySource: {
      url: "https://api.slack.com/apps",
      steps: [
        "Create a Slack app from scratch in the workspace, or open the app the team already made.",
        "Under OAuth & Permissions, add the bot token scopes the Agent needs (such as chat:write, channels:history, channels:read).",
        "Install the app to the workspace, and copy the Bot User OAuth Token, which begins with xoxb-.",
      ],
    },
  },
  hosts: ["https://slack.com"],
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "slack",
      authorizeUrl: "https://slack.com/oauth/v2/authorize",
      tokenUrl: "https://slack.com/api/oauth.v2.access",
      scopeSeparator: ",",
      scopes: [
        "channels:read",
        "channels:history",
        "groups:read",
        "groups:history",
        "im:read",
        "im:history",
        "mpim:read",
        "mpim:history",
        "chat:write",
        "reactions:read",
        "reactions:write",
        "pins:read",
        "pins:write",
        "users:read",
        "users:read.email",
        "usergroups:read",
        "files:read",
        "team:read",
      ],
      pkce: false,
      clientAuth: "body",
      tokenFormat: "form",
      allowApiKey: true,
      // Slack answers HTTP 200 `{ ok: false, error }` on OAuth errors and comma-delimited scopes.
      extractTokens: (body, status) => {
        if (status !== 200) return { kind: "unavailable" };
        if (at(body, "ok") !== true) {
          const error = at(body, "error");
          if (typeof error !== "string" || error === "")
            return { kind: "unavailable" };
          return {
            kind: "refused",
            error:
              /^(invalid_code|code_already_used|invalid_refresh_token|token_revoked|token_expired)$/.test(
                error,
              )
                ? "invalid_grant"
                : error,
          };
        }
        const accessToken = at(body, "access_token");
        if (typeof accessToken !== "string" || accessToken === "")
          return { kind: "unavailable" };
        const refreshToken = at(body, "refresh_token");
        const expiresIn = at(body, "expires_in");
        const rawScope = at(body, "scope");
        const scopes =
          typeof rawScope === "string"
            ? rawScope.split(/[\s,]+/).filter((scope) => scope !== "")
            : undefined;
        return {
          kind: "tokens",
          accessToken,
          ...(typeof refreshToken === "string" && refreshToken !== ""
            ? { refreshToken }
            : {}),
          ...(typeof expiresIn === "number" && expiresIn > 0
            ? { expiresIn }
            : {}),
          ...(scopes !== undefined && scopes.length > 0 ? { scopes } : {}),
        };
      },
      account: {
        url: "https://slack.com/api/auth.test",
        method: "POST",
        subject: (account) =>
          at(account, "ok") === true ? at(account, "team_id") : undefined,
        label: (account) =>
          at(account, "ok") === true ? at(account, "team") : undefined,
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
