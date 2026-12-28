// Writes the operations of providers/fundable from the OpenAPI document that Fundable publishes for
// its API.
//
//   bun providers/fundable/generate.ts && bunx biome check --write providers/fundable
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. The searches are POST requests that only read. Unlocking
// a person's email or phone is a GET that spends credits each time, so it is a write.
import { generateApp } from "../generate-app";
import { summaries } from "./summaries";

await generateApp({
  provider: "fundable",
  summaries,
  source: "Fundable OpenAPI Spec",
  url: "https://docs.tryfundable.ai/openapi.json",
  read: ["search-deals", "search-companies", "list-investors", "search-people"],
  write: ["get-person-email", "get-person-phone"],
  group: (found) => {
    const [, first] = found.path.split("/");
    return first === "company" || first === "companies"
      ? "Companies"
      : first === "investor" || first === "investors"
        ? "Investors"
        : first === "person" || first === "people"
          ? "People"
          : first === "deals"
            ? "Deals"
            : first === "alerts"
              ? "Alerts"
              : "Reference";
  },
});
