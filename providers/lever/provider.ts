import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf } from "../serve";
import listPostingsFixture from "./fixtures/list-postings.json" with {
  type: "json",
};
import { logo } from "./logo";

// Lever Postings API exposes public active job postings for companies hosted on Lever
// (`api.lever.co/v0/postings/{company}?mode=json`). Public, free, and requires no API key,
// so operations are `anonymous`. A 404 means the company is not hosted on Lever, which ends
// with `no_result` so multi-provider fallback can try other ATS boards.

const ORIGIN = "https://api.lever.co";

const listCompanyPostings: OperationDefinition = {
  name: "list-company-postings",
  meta: {
    summary: "List active job postings on a company's Lever job board",
    description:
      "Fetches all active open roles from a company's public Lever postings API by company slug (`company`, e.g. `palantir`). Returns 404 (`no_result`) when the slug has no public Lever board.",
  },
  examples: [
    { input: { path: { company: "palantir" }, query: { mode: "json" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      company: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9._-]+$",
      },
    },
    query: {
      mode: { type: "string", enum: ["json"] },
      location: { type: "string", minLength: 1 },
      team: { type: "string", minLength: 1 },
    },
  }),
  output: {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: { type: "string" },
        text: { type: "string" },
      },
    },
  },
  noResult: {
    when: ({ response }) =>
      response.status === 404 ||
      (response.status === 200 &&
        Array.isArray(response.body) &&
        response.body.length === 0),
  },
  request: {
    method: "GET",
    path: "/v0/postings/{company}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "jobs.company.list",
    input: (asked) => ({
      path: { company: String(asked.company).toLowerCase() },
      query: { mode: "json" },
    }),
    output: ({ input, response }) => {
      const jobs = entries(
        response.body,
        (posting) => {
          const created = at(posting, "createdAt");
          const postedAt =
            typeof created === "number" && Number.isFinite(created)
              ? new Date(created).toISOString()
              : undefined;
          return {
            id: textOf(at(posting, "id")),
            title: textOf(at(posting, "text")),
            department:
              textOf(at(posting, "categories", "department")) ??
              textOf(at(posting, "categories", "team")),
            location: textOf(at(posting, "categories", "location")),
            commitment: textOf(at(posting, "categories", "commitment")),
            workplace_type: textOf(at(posting, "workplaceType")),
            url: textOf(at(posting, "hostedUrl")),
            ...(postedAt === undefined ? {} : { posted_at: postedAt }),
          };
        },
        ["title"],
      );
      return {
        company: String(input.company).toLowerCase(),
        ats: "lever",
        total: listOf(response.body).length,
        jobs,
      };
    },
  },
};

export const lever: ProviderDefinition = {
  name: "lever",
  hosts: [ORIGIN],
  meta: {
    title: "Lever Job Boards",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Public Lever ATS job boards: live open roles, teams, locations, workplace type, and direct application URLs.",
    homepage: "https://www.lever.co/",
    documentation: "https://github.com/lever/postings-api",
    ask: [
      {
        say: "List open jobs at Palantir on Lever.",
        operation: "list-company-postings",
        sample: sampleOf(listPostingsFixture),
        reply:
          "Palantir's public Lever board lists live open roles with team, location, commitment, workplace type, and direct apply links.",
      },
    ],
  },
  operations: [listCompanyPostings],
};
