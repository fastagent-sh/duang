import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import listJobsFixture from "./fixtures/list-jobs.json" with { type: "json" };
import { logo } from "./logo";

// Greenhouse Job Board API exposes public active job postings for companies hosted on Greenhouse
// (`boards-api.greenhouse.io/v1/boards/{board}/jobs`). Public, free, and requires no API key,
// so operations are `anonymous`. A 404 means the company is not hosted on Greenhouse (or uses a
// different slug), which ends with `no_result` so multi-provider fallback tries Lever next.

const ORIGIN = "https://boards-api.greenhouse.io";

const listBoardJobs: OperationDefinition = {
  name: "list-board-jobs",
  meta: {
    summary: "List active job postings on a company's Greenhouse job board",
    description:
      "Fetches all active open roles from a company's public Greenhouse job board by board slug (`board`, e.g. `anthropic` or `stripe`). Returns 404 (`no_result`) when the slug has no public Greenhouse board.",
  },
  examples: [{ input: { path: { board: "anthropic" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      board: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9._-]+$",
      },
    },
    query: {
      content: { type: "boolean" },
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
    path: "/v1/boards/{board}/jobs",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "jobs.company.list",
    input: (asked) => ({
      path: { board: String(asked.company).toLowerCase() },
    }),
    output: ({ input, response }) => {
      const jobs = entries(
        at(response.body, "jobs"),
        (job) => {
          const idRaw = at(job, "id");
          const id =
            typeof idRaw === "number" || typeof idRaw === "string"
              ? String(idRaw)
              : undefined;
          const dept = textOf(at(job, "departments", 0, "name"));
          return {
            ...(id === undefined ? {} : { id }),
            title: textOf(at(job, "title")),
            ...(dept === undefined ? {} : { department: dept }),
            location: textOf(at(job, "location", "name")),
            url: textOf(at(job, "absolute_url")),
            posted_at: textOf(at(job, "first_published")),
            updated_at: textOf(at(job, "updated_at")),
          };
        },
        ["title"],
      );
      const total =
        wholeOf(at(response.body, "meta", "total")) ??
        listOf(at(response.body, "jobs")).length;
      return {
        company: String(input.company).toLowerCase(),
        ats: "greenhouse",
        total,
        jobs,
      };
    },
  },
};

export const greenhouse: ProviderDefinition = {
  name: "greenhouse",
  hosts: [ORIGIN],
  meta: {
    title: "Greenhouse Job Boards",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Public Greenhouse ATS job boards: live open roles, locations, departments, and direct application URLs.",
    homepage: "https://www.greenhouse.com/",
    documentation: "https://developers.greenhouse.io/job-board.html",
    ask: [
      {
        say: "List open jobs at Anthropic on Greenhouse.",
        operation: "list-board-jobs",
        sample: sampleOf(listJobsFixture, ["jobs", "meta"]),
        reply:
          "Anthropic's public Greenhouse board lists live open roles with locations, published dates, and direct Greenhouse URLs.",
      },
    ],
  },
  operations: [listBoardJobs],
};
