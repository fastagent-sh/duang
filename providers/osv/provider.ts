import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf } from "../serve";
import getVulnFixture from "./fixtures/get-vuln.json" with { type: "json" };
import queryVulnsFixture from "./fixtures/query-vulns.json" with {
  type: "json",
};
import { logo } from "./logo";

// OSV.dev (Open Source Vulnerabilities by Google) aggregates vulnerability advisories across npm,
// PyPI, crates.io, Go, Maven, Linux distros, GHSA, and CVE. Public, free, and requires no API key,
// so operations are `anonymous`.

const ORIGIN = "https://api.osv.dev";

function stringList(raw: Json | undefined): string[] | undefined {
  const out = listOf(raw).flatMap((item) => {
    const t = textOf(item);
    return t === undefined ? [] : [t];
  });
  return out.length === 0 ? undefined : out;
}

function refUrls(raw: Json | undefined): string[] | undefined {
  const out = listOf(raw)
    .flatMap((item) => {
      const url = textOf(at(item, "url"));
      return url === undefined ? [] : [url];
    })
    .slice(0, 10);
  return out.length === 0 ? undefined : out;
}

function severityOf(vuln: Json | undefined): string | undefined {
  return (
    textOf(at(vuln, "database_specific", "severity")) ??
    textOf(at(vuln, "severity", 0, "score"))
  );
}

const queryVulns: OperationDefinition = {
  name: "query-vulns",
  meta: {
    summary: "Query vulnerabilities affecting a package and version",
    description:
      "Posts a package ecosystem, name, and optional version to `api.osv.dev/v1/query` and returns matching open-source advisories.",
  },
  examples: [
    {
      input: {
        body: {
          package: { name: "lodash", ecosystem: "npm" },
          version: "4.17.20",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    body: {
      type: "object",
      properties: {
        package: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            ecosystem: { type: "string", minLength: 1 },
          },
          required: ["name", "ecosystem"],
        },
        version: { type: "string", minLength: 1 },
      },
      required: ["package"],
    },
  }),
  output: {
    type: "object",
    properties: {
      vulns: { type: "array" },
    },
  },
  noResult: {
    when: ({ response }) => {
      if (response.status !== 200) return false;
      const vulns = at(response.body, "vulns");
      return (
        vulns === undefined || (Array.isArray(vulns) && vulns.length === 0)
      );
    },
  },
  request: {
    method: "POST",
    path: "/v1/query",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "security.vulnerabilities.search",
    input: (asked) => ({
      body: {
        package: {
          name: String(asked.package),
          ecosystem: String(asked.ecosystem),
        },
        ...(typeof asked.version === "string"
          ? { version: asked.version }
          : {}),
      },
    }),
    output: ({ response }) => ({
      vulnerabilities: entries(
        at(response.body, "vulns"),
        (vuln) => {
          const aliases = stringList(at(vuln, "aliases"));
          const severity = severityOf(vuln);
          const refs = refUrls(at(vuln, "references"));
          return {
            id: textOf(at(vuln, "id")),
            summary: textOf(at(vuln, "summary")),
            ...(aliases === undefined ? {} : { aliases }),
            ...(severity === undefined ? {} : { severity }),
            published_at: textOf(at(vuln, "published")),
            modified_at: textOf(at(vuln, "modified")),
            ...(refs === undefined ? {} : { references: refs }),
          };
        },
        ["id"],
      ),
    }),
  },
};

const getVuln: OperationDefinition = {
  name: "get-vuln",
  meta: {
    summary: "Get a single vulnerability advisory by ID (OSV / GHSA / CVE)",
    description:
      "Fetches full advisory details from `api.osv.dev/v1/vulns/{id}` by OSV, GHSA, or CVE identifier.",
  },
  examples: [{ input: { path: { id: "GHSA-35jh-r3h4-6jhm" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      id: { type: "string", minLength: 4, pattern: "^[A-Za-z0-9_-]+$" },
    },
  }),
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
    },
    required: ["id"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/v1/vulns/{id}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "security.vulnerability.get",
    input: (asked) => ({ path: { id: String(asked.id) } }),
    output: ({ response }) => {
      const aliases = stringList(at(response.body, "aliases"));
      const severity = severityOf(response.body);
      const refs = refUrls(at(response.body, "references"));
      const summary = textOf(at(response.body, "summary"));
      const details = textOf(at(response.body, "details"));
      const published = textOf(at(response.body, "published"));
      const modified = textOf(at(response.body, "modified"));
      return {
        id: textOf(at(response.body, "id")) ?? "",
        ...(summary === undefined ? {} : { summary }),
        ...(details === undefined ? {} : { details }),
        ...(severity === undefined ? {} : { severity }),
        ...(aliases === undefined ? {} : { aliases }),
        ...(published === undefined ? {} : { published_at: published }),
        ...(modified === undefined ? {} : { modified_at: modified }),
        ...(refs === undefined ? {} : { references: refs }),
      };
    },
  },
};

export const osv: ProviderDefinition = {
  name: "osv",
  hosts: [ORIGIN],
  meta: {
    title: "OSV.dev",
    topics: ["code", "monitoring"],
    kind: "data",
    logo,
    summary:
      "Google's distributed Open Source Vulnerabilities database across npm, PyPI, crates.io, Go, Maven, GHSA, and CVE.",
    homepage: "https://osv.dev/",
    documentation: "https://google.github.io/osv.dev/api/",
    ask: [
      {
        say: "Check lodash 4.17.20 on npm for known vulnerabilities.",
        operation: "query-vulns",
        sample: sampleOf(queryVulnsFixture, ["vulns"]),
        reply:
          "OSV.dev returned known advisories for `lodash@4.17.20` including ReDoS and command injection GHSAs/CVEs.",
      },
      {
        say: "Look up GHSA-35jh-r3h4-6jhm details.",
        operation: "get-vuln",
        sample: sampleOf(getVulnFixture, ["id", "summary", "aliases"]),
        reply:
          "Advisory `GHSA-35jh-r3h4-6jhm` covers command injection in `lodash` prior to 4.17.21.",
      },
    ],
  },
  operations: [queryVulns, getVuln],
};
