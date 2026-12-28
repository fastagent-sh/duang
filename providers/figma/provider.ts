import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Figma: a team's Figma files and libraries: files and their nodes, versions, comments and reactions, images of nodes, components, component sets and styles, projects and folders, design variables, dev resources, library analytics, activity logs and payments, through Figma's REST API with a personal access token that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Figma with a credential.
// Figma answers 403 for a token it does not know or has expired (Invalid token), and also for a file the member cannot see: the body tells them apart, so a 403 is a rejection unless it says the token is invalid, which is a refused credential.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status !== 403) return undefined;
  return /invalid token|token expired|token is invalid/i.test(
    JSON.stringify(response.body ?? ""),
  )
    ? "credential_refused"
    : "provider_rejected";
};

export const figma: ProviderDefinition = {
  name: "figma",
  meta: {
    title: "Figma",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Figma: files and nodes, versions, comments, images, components and styles, projects, variables, dev resources, analytics.",
    homepage: "https://www.figma.com",
    documentation: "https://developers.figma.com/docs/rest-api",
    ask: [
      {
        say: "List the comments on the Checkout file that are not resolved.",
        operation: "get-comments",
      },
      {
        say: "Reply to the comment on the Pricing frame saying it is fixed.",
        operation: "post-comment",
      },
      {
        say: "Export node 12:34 of the Brand file as a PNG.",
        operation: "get-images",
      },
    ],
    limits: [
      "It cannot make or read webhooks, which carry a passcode, or personal access tokens.",
      "It reads the design (files, nodes, images) and changes comments, dev resources and variables: the canvas itself is not edited.",
      "It reaches the files and teams the token's owner can open, within the scopes the token was given.",
    ],
    keySource: {
      url: "https://www.figma.com/settings",
      steps: [
        "Open Settings, then Security, and Personal access tokens.",
        "Generate a new token, with only the scopes the Agent needs (such as file_content:read).",
        "Copy the token; Figma shows it once.",
      ],
    },
  },
  hosts: ["https://api.figma.com"],
  headers: { Accept: "application/json" },
  // Personal access tokens are sent in `X-Figma-Token`, while OAuth 2.0 tokens use `Authorization: Bearer`.
  auth: {
    oauth: {
      app: "figma",
      authorizeUrl: "https://www.figma.com/oauth",
      tokenUrl: "https://api.figma.com/v1/oauth/token",
      refreshUrl: "https://api.figma.com/v1/oauth/refresh",
      scopes: [
        "current_user:read",
        "file_content:read",
        "file_metadata:read",
        "file_comments:read",
        "file_comments:write",
        "file_versions:read",
        "folders:read",
        "folder_metadata:read",
        "library_assets:read",
        "library_content:read",
        "file_dev_resources:read",
        "file_dev_resources:write",
      ],
      pkce: true,
      clientAuth: "basic",
      tokenFormat: "form",
      allowApiKey: true,
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
      account: {
        url: "https://api.figma.com/v1/me",
        subject: (account) => at(account, "id"),
        label: (account) => at(account, "email") ?? at(account, "handle"),
        avatar: (account) => at(account, "img_url"),
      },
    },
    inject: [{ in: "header", name: "X-Figma-Token", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
