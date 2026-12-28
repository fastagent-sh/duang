import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches job postings has in common: a role/keyword query, optional
// location and limit, and the matching job postings with title, company, location, url and date.
export const jobsSearch: CapabilityDefinition = {
  name: "jobs.search",
  meta: {
    title: "Search job postings",
    topics: ["gtm"],
    subject: "jobs",
    summary:
      "Search active job postings by role, skill, or keyword with company and location.",
    description:
      "Asks the providers that serve it, one after another, for job postings matching `query` (such as a job title or skill), optionally narrowed by `location`, up to `limit` results (20 unless another is given). Returns `jobs`, each with `title` and, where the provider says them, `company`, `location`, `url`, `posted_at`, `remote` and `technologies`. A query that finds nothing ends with no result.",
    notes: [
      "Providers index different career sites and job boards, so results and freshness vary.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      location: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      jobs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            company: { type: "string" },
            location: { type: "string" },
            url: { type: "string" },
            posted_at: { type: "string" },
            remote: { type: "boolean" },
            technologies: { type: "array", items: { type: "string" } },
          },
          required: ["title"],
        },
      },
    },
    required: ["jobs"],
  },
  examples: [
    { input: { query: "Senior Frontend Engineer", location: "United States" } },
    { input: { query: "coffee", limit: 5 } },
  ],
};
