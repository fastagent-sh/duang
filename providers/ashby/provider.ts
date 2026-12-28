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

// Ashby Posting API exposes public active job postings for companies hosted on Ashby
// (`api.ashbyhq.com/posting-api/job-board/{board}`). Public, free, and requires no API key,
// so operations are `anonymous`. A 404 means the company is not hosted on Ashby (or uses a
// different board slug), which ends with `no_result` so multi-provider ATS fallback continues.

const ORIGIN = "https://api.ashbyhq.com";

const listBoardJobs: OperationDefinition = {
  name: "list-board-jobs",
  meta: {
    summary: "List active job postings on a company's Ashby job board",
    description:
      "Fetches all active open roles from a company's public Ashby job board by board slug (`board`, e.g. `linear` or `openai`). Returns 404 (`no_result`) when the slug has no public Ashby board.",
  },
  examples: [{ input: { path: { board: "linear" } } }],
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
      includeCompensation: { type: "boolean" },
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
    path: "/posting-api/job-board/{board}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "jobs.company.list",
    input: (asked) => ({
      path: { board: String(asked.company).toLowerCase() },
      query: { includeCompensation: true },
    }),
    output: ({ input, response }) => {
      const jobs = entries(
        at(response.body, "jobs"),
        (job) => {
          const id = textOf(at(job, "id"));
          const department =
            textOf(at(job, "department")) ?? textOf(at(job, "team"));
          const workplaceRaw = textOf(at(job, "workplaceType"));
          const isRemote = at(job, "isRemote");
          const workplace_type =
            workplaceRaw ?? (isRemote === true ? "Remote" : undefined);
          return {
            ...(id === undefined ? {} : { id }),
            title: textOf(at(job, "title")),
            ...(department === undefined ? {} : { department }),
            location: textOf(at(job, "location")),
            commitment: textOf(at(job, "employmentType")),
            ...(workplace_type === undefined ? {} : { workplace_type }),
            url: textOf(at(job, "jobUrl")) ?? textOf(at(job, "applyUrl")),
            posted_at: textOf(at(job, "publishedAt")),
          };
        },
        ["title"],
      );
      const total = listOf(at(response.body, "jobs")).length;
      return {
        company: String(input.company).toLowerCase(),
        ats: "ashby",
        total,
        jobs,
      };
    },
  },
};

export const ashby: ProviderDefinition = {
  name: "ashby",
  hosts: [ORIGIN],
  meta: {
    title: "Ashby Job Boards",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Public Ashby ATS job boards: live open roles, departments, locations, workplace types, and direct application URLs.",
    homepage: "https://www.ashbyhq.com/",
    documentation: "https://developers.ashbyhq.com/docs/public-job-posting-api",
    ask: [
      {
        say: "List open jobs at Linear on Ashby.",
        operation: "list-board-jobs",
        sample: sampleOf(listJobsFixture, ["jobs"]),
        reply:
          "Linear's public Ashby job board lists live open roles with departments, remote status, employment type, and direct Ashby URLs.",
      },
    ],
  },
  operations: [listBoardJobs],
};
