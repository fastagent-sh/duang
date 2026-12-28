// Writes the operations of providers/incidentio from the OpenAPI document that incident.io
// publishes for its API.
//
//   bun providers/incidentio/generate.ts && bunx biome check --write providers/incidentio
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, webhook signing secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "incidentio",
  source: "api.incident.io/v1/openapiV3.json",
  url: "https://api.incident.io/v1/openapiV3.json",
  // A record made through the API names the key it was made with in `creator.api_key`, which is
  // the key's id and name, not the key: these are kept.
  keep: ({ path }) =>
    /^\/(v1\/(alert_notes|maintenance_windows)|v2\/(incident_activity_log_entries|incident_timeline_items|incident_updates|incidents|pay_reports|policy_findings)|v3\/(actions|follow_ups))(\/|$)/.test(
      path,
    ),
});
