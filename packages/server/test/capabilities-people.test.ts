import type { Json } from "@duang-ai/engine/definition";
import { apollo } from "@duang-ai/providers/apollo";
import { contextDev } from "@duang-ai/providers/context-dev";
import { findymail } from "@duang-ai/providers/findymail";
import { fundable } from "@duang-ai/providers/fundable";
import { hunter } from "@duang-ai/providers/hunter";
import { peopleDataLabs } from "@duang-ai/providers/people-data-labs";
import { theCompaniesApi } from "@duang-ai/providers/the-companies-api";
import { theirstack } from "@duang-ai/providers/theirstack";
import { expect, test } from "vitest";
import {
  capabilityProblemsOf,
  given,
  problemsOf,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(
  apollo,
  contextDev,
  findymail,
  fundable,
  hunter,
  peopleDataLabs,
  theCompaniesApi,
  theirstack,
);

// What the people and company capabilities give, from answers recorded of the providers
// (providers/*/fixtures), and the refusals a mapping makes before anything is sent. Apollo's and the
// others' successes could not be recorded without a key and a paid plan, so only what they refuse is here.

const FIND = { full_name: "Jane Doe", domain: "reddit.com" };

const VERIFY = { email: "jane.doe@example.com" };

test("a phone is not asked for, since Apollo delivers it later to a webhook that a call cannot receive", () => {
  expect(
    problemsOf("apollo/match-person", {
      query: { name: "A", reveal_phone_number: true },
    }),
  ).toEqual(["/query/reveal_phone_number Instance does not match false."]);
});

test("people.enrich is refused, before anything is sent, when it cannot tell who", () => {
  for (const input of [
    {},
    { full_name: "Jordan Blake" },
    { domain: "northstaranalytics.io" },
    { email: "x" },
    { email: "a@b.example", reveal_phone_number: true },
  ])
    expect(
      capabilityProblemsOf("people.enrich", input).length,
      JSON.stringify(input),
    ).toBeGreaterThan(0);
});

test("people.search is refused, before anything is sent, without a filter or with one it does not take", () => {
  for (const input of [
    {},
    { limit: 10 },
    { titles: [] },
    { titles: ["cto"], limit: 101 },
    { titles: ["cto"], seniorities: ["vp"] },
  ])
    expect(
      capabilityProblemsOf("people.search", input).length,
      JSON.stringify(input),
    ).toBeGreaterThan(0);
});

test("companies.search is refused, before anything is sent, without a filter or with one it does not take", () => {
  for (const input of [
    {},
    { limit: 10 },
    { employee_ranges: ["many"] },
    { name: "x", limit: 0 },
    { name: "x", industries: ["software"] },
  ])
    expect(
      capabilityProblemsOf("companies.search", input).length,
      JSON.stringify(input),
    ).toBeGreaterThan(0);
});

test("a profile with no number is no result, whether it is asked for by address or by username", () => {
  for (const name of [
    "find-phone-no-result",
    "find-phone-no-result-username",
  ]) {
    const { input, answer } = recorded("findymail", name);
    const profile = input.body as Record<string, Json>;
    expect(
      given("people.phone.find", "findymail", profile, answer).kind,
      name,
    ).toBe("no_result");
  }
});

test("what each provider found is the address, and what neither has is no result", () => {
  for (const provider of ["hunter", "findymail"]) {
    const found = given(
      "people.email.find",
      provider,
      FIND,
      recorded(provider, "find-email").answer,
    );
    expect(found.kind, provider).toBe("succeeded");
    expect(found.output, provider).toEqual({
      email: "jane.doe@example.com",
    });
    expect(
      given(
        "people.email.find",
        provider,
        FIND,
        recorded(provider, "find-email-no-result").answer,
      ).kind,
      provider,
    ).toBe("no_result");
  }
});

test("an address both providers can check is told valid or not", () => {
  const verdict = (provider: string, name: string): boolean | undefined =>
    (
      given(
        "people.email.verify",
        provider,
        VERIFY,
        recorded(provider, name).answer,
      ).output as { valid?: boolean } | undefined
    )?.valid;
  expect(verdict("findymail", "verify-email")).toBe(true);
  expect(verdict("findymail", "verify-email-no-such-mailbox")).toBe(false);
  expect(verdict("hunter", "verify-email")).toBe(true);
  expect(verdict("hunter", "verify-email-no-such-mailbox")).toBe(false);
});

test("companies.search gives companies with names from each sold GTM provider", () => {
  for (const [provider, fixture, input] of [
    ["the-companies-api", "search-companies", { name: "stripe", limit: 3 }],
    ["theirstack", "search-companies", { locations: ["US"], limit: 1 }],
    ["fundable", "search-company", { name: "stripe" }],
    [
      "people-data-labs",
      "company-search",
      { locations: ["united states"], limit: 2 },
    ],
    ["context-dev", "search-companies", { name: "stripe" }],
  ] as const) {
    const result = given(
      "companies.search",
      provider,
      input,
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    const companies = (result.output as { companies: { name: string }[] })
      .companies;
    expect(companies.length, provider).toBeGreaterThan(0);
    expect(typeof companies[0]?.name, provider).toBe("string");
  }
  expect(
    providerProblemsOf("companies.search", "fundable", {
      locations: ["germany"],
    }),
  ).not.toEqual([]);
  expect(
    providerProblemsOf("companies.search", "the-companies-api", {
      locations: ["germany"],
    }),
  ).not.toEqual([]);
});

test("people.search gives people from People Data Labs and Context.dev", () => {
  for (const [provider, fixture, input] of [
    [
      "people-data-labs",
      "person-search",
      { titles: ["engineer"], locations: ["united states"], limit: 2 },
    ],
    [
      "context-dev",
      "search-people",
      { titles: ["CTO"], company_domains: ["notion.com"] },
    ],
  ] as const) {
    const result = given(
      "people.search",
      provider,
      input,
      recorded(provider, fixture).answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    const people = (
      result.output as { people: { first_name?: string; title?: string }[] }
    ).people;
    expect(people.length, provider).toBeGreaterThan(0);
  }
});

test("companies.enrich gives brand metadata from Context.dev", () => {
  const result = given(
    "companies.enrich",
    "context-dev",
    { domain: "stripe.com" },
    recorded("context-dev", "retrieve-brand").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  expect(result.output).toMatchObject({
    name: "Sample text 790",
    domain: "stripe.com",
    country: "United States",
    linkedin_url: "https://linkedin.com/company/sample811",
  });
});

test("companies.enrich falls back to website/tagline descriptions and treats stub profiles from The Companies API as no_result", () => {
  const websiteFallback = given(
    "companies.enrich",
    "the-companies-api",
    { domain: "supabase.com" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        about: { name: "Supabase", industry: "software-development" },
        domain: { domain: "supabase.com" },
        descriptions: {
          tagline: "The open source alternative to Firebase",
          website:
            "Build production-grade applications with a Postgres database.",
        },
        socials: null,
        locations: { headquarters: { country: { name: "United States" } } },
      },
    },
  );
  expect(websiteFallback.kind).toBe("succeeded");
  expect(websiteFallback.outputProblems).toEqual([]);
  expect(websiteFallback.output).toMatchObject({
    name: "Supabase",
    domain: "supabase.com",
    country: "United States",
    description:
      "Build production-grade applications with a Postgres database.",
  });

  const stub = given(
    "companies.enrich",
    "the-companies-api",
    { domain: "firecrawl.dev" },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        about: {
          name: "Firecrawl",
          industry: "it-services-and-it-consulting",
        },
        domain: { domain: "firecrawl.dev" },
        descriptions: null,
        socials: null,
        locations: null,
      },
    },
  );
  expect(stub.kind).toBe("no_result");
});
