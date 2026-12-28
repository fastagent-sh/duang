import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Docusign: a team's Docusign eSignature account: envelopes (create, send, void, correct, read status), their documents, recipients and tabs, templates, folders, brands, users and groups, signing groups, PowerForms, account settings and Connect configurations' records, through the eSignature REST API (version 2.1) with an authorization that a member grants in the browser. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Docusign with a credential.
// Docusign answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope or a permission the member lacks, which is not the connection's to mend. Every path begins with the account's id (`/v2.1/accounts/{accountId}`), which with the account's data center is in the `accounts` of https://account.docusign.com/oauth/userinfo. Each data center is a host, and the first is the default. The deployer registers the app (OAUTH_DOCUSIGN_CLIENT_ID and OAUTH_DOCUSIGN_CLIENT_SECRET).

export const docusign: ProviderDefinition = {
  name: "docusign",
  meta: {
    title: "Docusign",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Docusign eSignature: envelopes, documents, recipients and tabs, templates, folders, brands, users, groups and PowerForms.",
    homepage: "https://www.docusign.com",
    documentation:
      "https://developers.docusign.com/docs/esign-rest-api/reference/",
    ask: [
      {
        say: "Send the NDA template to ana@example.com for signature.",
        operation: "envelopes-post-envelopes",
      },
      {
        say: "Which envelopes are still waiting for a signature?",
        operation: "envelopes-get-envelopes",
      },
      {
        say: "Void the envelope sent to Ben yesterday, because the price changed.",
        operation: "envelopes-put-envelope",
      },
    ],
    limits: [
      "An envelope sent reaches real signers, and a completed one is a legal record that cannot be undone; a sent one can only be voided.",
      "Every operation takes the account's id, which the authorization's userinfo names; this provider does not call it.",
      "It cannot make or read integration keys, secrets, passwords or Connect's HMAC keys, or upload a document as a file.",
    ],
  },
  hosts: [
    "https://www.docusign.net/restapi",
    "https://na1.docusign.net/restapi",
    "https://na2.docusign.net/restapi",
    "https://na3.docusign.net/restapi",
    "https://na4.docusign.net/restapi",
    "https://eu.docusign.net/restapi",
    "https://au.docusign.net/restapi",
    "https://ca.docusign.net/restapi",
  ],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "docusign",
      authorizeUrl: "https://account.docusign.com/oauth/auth",
      tokenUrl: "https://account.docusign.com/oauth/token",
      scopes: ["signature", "extended"],
      clientAuth: "basic",
      account: {
        url: "https://account.docusign.com/oauth/userinfo",
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
