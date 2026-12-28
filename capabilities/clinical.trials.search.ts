import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every clinical trial registry search has in common: a condition, drug, or sponsor query in,
// and matching studies with NCT/trial ID, title, status, phases, sponsor, and conditions out.
export const clinicalTrialsSearch: CapabilityDefinition = {
  name: "clinical.trials.search",
  meta: {
    title: "Search clinical trials",
    topics: ["papers"],
    subject: "healthcare",
    summary:
      "Search registered clinical trials (ClinicalTrials.gov) by drug, condition, or sponsor.",
    description:
      "Asks the clinical trial registries that serve it for studies matching `query` (such as a drug name, disease condition, or sponsor), up to `limit` studies (10 unless another is given). Returns `trials`, each with `id`, `title`, and where available `status`, `study_type`, `phases`, `sponsor`, `conditions`, `enrollment`, `start_date`, `completion_date` and `url`. A query with no matching trials ends with no result.",
    notes: [
      "Data comes from ClinicalTrials.gov and is for informational research, not medical advice.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 2 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      trials: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            status: { type: "string" },
            study_type: { type: "string" },
            phases: { type: "array", items: { type: "string" } },
            sponsor: { type: "string" },
            conditions: { type: "array", items: { type: "string" } },
            enrollment: { type: "integer" },
            start_date: { type: "string" },
            completion_date: { type: "string" },
            url: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["trials"],
  },
  examples: [
    { input: { query: "ozempic", limit: 3 } },
    { input: { query: "alzheimer", limit: 5 } },
  ],
};
