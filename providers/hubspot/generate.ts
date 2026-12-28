// Writes the operations of providers/hubspot from the OpenAPI documents that HubSpot publishes for
// its public API (HubSpot/HubSpot-public-api-spec-collection), one per product, put together as one.
//
//   bun providers/hubspot/generate.ts && bunx biome check --write providers/hubspot
//
// Only the CRM and the marketing that a team sells and writes with are written: contacts,
// companies, deals, tickets, products, line items, quotes, notes, tasks, calls, meetings, owners,
// pipelines, properties, lists, imports and exports, associations, custom objects, forms and
// marketing emails.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp, mergeSpecs, nameFromPath } from "../generate-app";
import { summaries } from "./summaries";

const BASE =
  "https://raw.githubusercontent.com/HubSpot/HubSpot-public-api-spec-collection/main/PublicApiSpecs";
const SPECS = [
  "CRM/Contacts/Rollouts/107729/v3/contacts.json",
  "CRM/Companies/Rollouts/424/v3/companies.json",
  "CRM/Deals/Rollouts/424/v3/deals.json",
  "CRM/Tickets/Rollouts/424/v3/tickets.json",
  "CRM/Products/Rollouts/424/v3/products.json",
  "CRM/Line Items/Rollouts/424/v3/lineItems.json",
  "CRM/Quotes/Rollouts/424/v3/quotes.json",
  "CRM/Notes/Rollouts/424/v3/notes.json",
  "CRM/Tasks/Rollouts/424/v3/tasks.json",
  "CRM/Calls/Rollouts/424/v3/calls.json",
  "CRM/Meetings/Rollouts/424/v3/meetings.json",
  "CRM/Crm Owners/Rollouts/146888/v3/crmOwners.json",
  "CRM/Pipelines/Rollouts/145896/v3/pipelines.json",
  "CRM/Properties/Rollouts/145899/v3/properties.json",
  "CRM/Imports/Rollouts/144903/v3/imports.json",
  "CRM/Lists/Rollouts/144891/v3/lists.json",
  "CRM/Associations/Rollouts/130902/v4/associations.json",
  "CRM/Exports/Rollouts/95922/v3/exports.json",
  "CRM/Custom Objects/Rollouts/424/v3/customObjects.json",
  "Marketing/Forms/Rollouts/144909/v3/forms.json",
  "Marketing/Marketing Emails/Rollouts/145892/v3/marketingEmails.json",
];

await generateApp({
  provider: "hubspot",
  summaries,
  source: "HubSpot public API spec collection",
  document: await mergeSpecs(SPECS.map((path) => encodeURI(`${BASE}/${path}`))),
  // The names the document gives are the path twice over; the name is made from the method and
  // the path, with the ids HubSpot gives its object types said as what they are.
  rename: ({ method, path }) =>
    nameFromPath(
      method,
      path.replace(/\/0-(\d+)(?=\/|$)/g, (_whole, id: string) => {
        const named: Record<string, string> = {
          "1": "contacts",
          "2": "companies",
          "3": "deals",
          "5": "tickets",
          "7": "products",
          "8": "line-items",
          "14": "quotes",
          "27": "tasks",
          "46": "notes",
          "47": "meetings",
          "48": "calls",
        };
        return `/${named[id] ?? `object-${id}`}`;
      }),
      /^\/(crm\/v\d|marketing\/v\d|marketing-emails\/v\d|crm)/,
    ),
  // Keyed by the name the document gives, which is the one the example is looked up by.
  examples: {
    ...Object.fromEntries(
      [
        "contacts",
        "companies",
        "0-3",
        "tickets",
        "products",
        "line-items",
        "quotes",
        "notes",
        "tasks",
        "calls",
        "meetings",
      ].map((kind) => [
        `post-crm-v3-objects-${kind}-create`,
        { body: { properties: { name: "Example" }, associations: [] } },
      ]),
    ),
    "post-crm-v3-objects-contacts-create": {
      body: {
        properties: { email: "ana@example.com" },
        associations: [
          {
            to: { id: "1" },
            types: [
              { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 1 },
            ],
          },
        ],
      },
    },
  },
  // POST operations that only read: the searches and the batch reads.
  read: (name) => /search|batch-read/.test(name),
  prepareDocument: (document) => {
    document.servers = [{ url: "https://api.hubapi.com" }];
  },
});
