import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Webflow: a team's Webflow sites: sites and their domains, pages and their content and metadata, CMS collections, fields and items (create, update, publish), forms and their submissions, assets and folders, ecommerce products, orders and inventory, comments, redirects, custom code, webhooks and the activity log, through the Webflow Data API (version 2) with a site or workspace API token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Webflow with a credential.
// Webflow answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for a scope the token was not given, which is not the connection's to mend. A token is for a site, or for a workspace, and has the scopes it was made with. A list is paged by `offset` and `limit`. The names are made from the resource and the action.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const webflow: ProviderDefinition = {
  name: "webflow",
  meta: {
    title: "Webflow",
    topics: ["content"],
    kind: "app",
    logo,
    summary:
      "A team's Webflow: sites, pages, CMS collections and items, forms, assets, ecommerce orders and products, redirects and webhooks.",
    homepage: "https://webflow.com",
    documentation:
      "https://developers.webflow.com/data/reference/rest-introduction",
    ask: [
      {
        say: "Publish the site to its custom domains.",
        operation: "sites-publish",
      },
      {
        say: "List the blog posts in the CMS that are still drafts.",
        operation: "collections-items-list-items",
      },
      {
        say: "Create a live blog post titled 'Launch day' in the blog collection.",
        operation: "collections-items-create-item-live",
      },
    ],
    limits: [
      "Publishing a site or an item makes it live to every visitor, and deleting an item or a page cannot be undone.",
      "It cannot upload an asset's file, which is sent to Amazon S3 with a signed form, or make or read API tokens.",
      "A token reaches the site or the workspace it was made for.",
    ],
    keySource: {
      url: "https://webflow.com/dashboard/account/integrations",
      steps: [
        "Open the site's Settings, then Apps & integrations, then API access.",
        "Generate a site token with only the scopes the team needs.",
        "Copy the token; Webflow shows it once.",
      ],
    },
  },
  hosts: ["https://api.webflow.com/v2"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
