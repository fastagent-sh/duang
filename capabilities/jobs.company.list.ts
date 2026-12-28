import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every ATS public job board provider has in common: a company's career board slug in, and
// that company's active open roles with title, department/team, location, and direct URL out.
export const jobsCompanyList: CapabilityDefinition = {
  name: "jobs.company.list",
  meta: {
    title: "List a company's open jobs (ATS)",
    topics: ["gtm"],
    subject: "jobs",
    summary:
      "Fetch live open roles directly from a company's public ATS job board (Greenhouse, Lever, Ashby, Workable).",
    description:
      "Asks the ATS job board providers that serve it, one after another, for active job postings at `company` (the company's public ATS board slug, such as `anthropic`, `palantir`, `linear`, or `careers`). Providers automatically fall back when a company is not hosted on the first ATS. Returns `company`, `ats`, `total`, and `jobs`, each with `title` and where available `id`, `department`, `location`, `commitment`, `workplace_type`, `url`, `posted_at` and `updated_at`. If the company has no matching public board or no open roles, the call ends with no result.",
    notes: [
      "Direct ATS boards return the full live list of active postings without truncating rows.",
      "Use lowercase board slugs (the segment in `job-boards.greenhouse.io/<slug>`, `jobs.lever.co/<slug>`, `jobs.ashbyhq.com/<slug>`, or `apply.workable.com/<slug>`).",
    ],
  },
  input: {
    type: "object",
    properties: {
      company: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9._-]+$",
      },
    },
    required: ["company"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      company: { type: "string" },
      ats: { type: "string" },
      total: { type: "integer" },
      jobs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            department: { type: "string" },
            location: { type: "string" },
            commitment: { type: "string" },
            workplace_type: { type: "string" },
            url: { type: "string" },
            posted_at: { type: "string" },
            updated_at: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["company", "jobs"],
  },
  examples: [
    { input: { company: "anthropic" } },
    { input: { company: "palantir" } },
  ],
};
