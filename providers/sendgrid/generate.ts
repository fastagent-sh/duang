// Writes the operations of providers/sendgrid from the OpenAPI documents that Twilio SendGrid
// publishes for its v3 API, one per product, put together as one.
//
//   bun providers/sendgrid/generate.ts && bunx biome check --write providers/sendgrid
//
// Only what a team sends and measures its email with is written: mail send and scheduled sends,
// marketing contacts, lists, segments, single sends, designs, senders and custom fields, templates,
// suppressions, statistics and email activity, domain authentication, link branding, verified
// senders, mail and tracking settings, alerts, teammates and subusers. The rest (API keys, event
// webhooks with their signing keys, SSO, account provisioning, IP management, the integrations and
// the legacy marketing campaigns, whose names are those of the new ones) is not.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

const BASE =
  "https://raw.githubusercontent.com/twilio/sendgrid-oai/main/spec/json";
const PRODUCTS = [
  "mail",
  "scheduled_sends",
  "mc_contacts",
  "mc_lists",
  "mc_segments_2.0",
  "mc_singlesends",
  "mc_designs",
  "mc_senders",
  "mc_custom_fields",
  "mc_stats",
  "templates",
  "suppressions",
  "stats",
  "email_activity",
  "domain_authentication",
  "link_branding",
  "verified_senders",
  "mail_settings",
  "tracking_settings",
  "alerts",
  "teammates",
  "subusers",
  "reverse_dns",
  "enforced_tls",
  "recipients_data_erasure",
];

await generateApp({
  provider: "sendgrid",
  source: "twilio/sendgrid-oai",
  document: await mergeSpecs(
    PRODUCTS.map((name) => `${BASE}/tsg_${name}_v3.json`),
  ),
});
