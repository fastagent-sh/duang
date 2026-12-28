import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PandaDoc: a team's PandaDoc workspace: documents (create from a template, send, status, recipients, fields, sections, attachments, audit trail, links, reminders, move to a folder, transfer ownership), templates and folders, contacts, the content library, catalog items, linked objects, notarization requests, members, logs and workspace privacy settings, through PandaDoc's public API with an API key that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against PandaDoc with a credential.
// PandaDoc answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the member's role or plan does not allow, which is not the connection's to mend. The key is sent in the Authorization header after `API-Key `. Names are those of the reference. What takes a file as a body is not here.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const pandadoc: ProviderDefinition = {
  name: "pandadoc",
  meta: {
    title: "PandaDoc",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's PandaDoc: documents and templates, recipients and fields, send and status, folders, contacts, content library and notarization.",
    homepage: "https://www.pandadoc.com",
    documentation: "https://developers.pandadoc.com/reference/about",
    ask: [
      {
        say: "Create a contract from the MSA template for Acme and send it to ben@acme.example.",
        operation: "create-document",
      },
      {
        say: "Which documents are waiting for a signature?",
        operation: "list-documents",
      },
      {
        say: "Send the draft contract to its recipients.",
        operation: "send-document",
      },
    ],
    limits: [
      "A document sent reaches real recipients, and a completed one is a legal record; a sent one can only be voided or deleted.",
      "It cannot make or read API keys, OAuth tokens or webhook shared keys, or upload a file as a body.",
      "A sandbox key and a production key reach different data.",
    ],
    keySource: {
      url: "https://app.pandadoc.com/a/#/settings/api-dev-center/",
      steps: [
        "Open Settings, then Integrations, then Developer Dashboard.",
        "Create a production API key.",
        "Copy the key.",
      ],
    },
  },
  hosts: ["https://api.pandadoc.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "API-Key {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
