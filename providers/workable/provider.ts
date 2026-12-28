import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf } from "../serve";
import listJobsFixture from "./fixtures/list-jobs.json" with { type: "json" };
import { logo } from "./logo";

// Workable public widget API exposes active open job postings for companies hosted on Workable
// (`apply.workable.com/api/v1/widget/accounts/{account}`). Public, free, and requires no API key,
// so operations are `anonymous`. A 404 means the company is not hosted on Workable (or uses a
// different account slug), ending with `no_result` for multi-ATS fallback.

const ORIGIN = "https://apply.workable.com";

const listAccountJobs: OperationDefinition = {
  name: "list-account-jobs",
  meta: {
    summary: "List active job postings on a company's Workable job board",
    description:
      "Fetches active open roles from a company's public Workable job board by account slug (`account`, e.g. `careers`). Returns 404 (`no_result`) when the slug has no public Workable board.",
  },
  examples: [{ input: { path: { account: "careers" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      account: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9._-]+$",
      },
    },
  }),
  output: {
    type: "object",
    properties: {
      jobs: { type: "array" },
    },
    required: ["jobs"],
  },
  noResult: {
    when: ({ response }) => {
      const jobs = at(response.body, "jobs");
      return (
        response.status === 404 ||
        (response.status === 200 && Array.isArray(jobs) && jobs.length === 0)
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v1/widget/accounts/{account}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "jobs.company.list",
    input: (asked) => ({
      path: { account: String(asked.company).toLowerCase() },
    }),
    output: ({ input, response }) => {
      const jobs = entries(
        at(response.body, "jobs"),
        (job) => {
          const city = textOf(at(job, "city"));
          const country = textOf(at(job, "country"));
          const location =
            city && country
              ? `${city}, ${country}`
              : (city ?? country ?? undefined);
          const telecommuting = at(job, "telecommuting");
          return {
            id: textOf(at(job, "shortcode")),
            title: textOf(at(job, "title")),
            department: textOf(at(job, "department")),
            ...(location === undefined ? {} : { location }),
            commitment: textOf(at(job, "employment_type")),
            ...(telecommuting === true ? { workplace_type: "Remote" } : {}),
            url: textOf(at(job, "url")) ?? textOf(at(job, "shortlink")),
            posted_at:
              textOf(at(job, "published_on")) ?? textOf(at(job, "created_at")),
          };
        },
        ["title"],
      );
      const total = listOf(at(response.body, "jobs")).length;
      return {
        company: String(input.company).toLowerCase(),
        ats: "workable",
        total,
        jobs,
      };
    },
  },
};

export const workable: ProviderDefinition = {
  name: "workable",
  hosts: [ORIGIN],
  meta: {
    title: "Workable Job Boards",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Public Workable ATS job boards: live open roles, departments, locations, remote flags, and direct application URLs.",
    homepage: "https://www.workable.com/",
    documentation: "https://workable.readme.io/",
    ask: [
      {
        say: "List open jobs on Workable's public career board.",
        operation: "list-account-jobs",
        sample: sampleOf(listJobsFixture, ["name", "jobs"]),
        reply:
          "Workable's public widget endpoint returns active postings with department, city/country, employment type, and direct apply links.",
      },
    ],
  },
  operations: [listAccountJobs],
};
