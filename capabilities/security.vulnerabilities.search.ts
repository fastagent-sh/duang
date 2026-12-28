import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every package vulnerability database has in common: an ecosystem, package name, and optional
// version in, and matching advisories (CVE / GHSA / OSV IDs, summaries, aliases, and references) out.
export const securityVulnerabilitiesSearch: CapabilityDefinition = {
  name: "security.vulnerabilities.search",
  meta: {
    title: "Search package security vulnerabilities",
    topics: ["code", "monitoring"],
    subject: "security",
    summary:
      "Query open-source vulnerability advisories (OSV / GHSA / CVE) by package ecosystem, name, and optional version.",
    description:
      "Asks the vulnerability providers that serve it for known advisories affecting `package` in `ecosystem` (`npm`, `PyPI`, `crates.io`, `Go`, `Maven`, `NuGet`, `RubyGems`, `Packagist`, `Debian`, `Alpine`), optionally pinned to `version`. Returns `vulnerabilities`, each with `id`, and where available `summary`, `aliases`, `severity`, `published_at`, `modified_at` and `references`. A clean package with no matching vulnerabilities ends with no result.",
    notes: [
      "Pair with `security.vulnerability.get` to inspect the full advisory record for a specific CVE or GHSA ID.",
    ],
  },
  input: {
    type: "object",
    properties: {
      ecosystem: {
        type: "string",
        enum: [
          "npm",
          "PyPI",
          "crates.io",
          "Go",
          "Maven",
          "NuGet",
          "RubyGems",
          "Packagist",
          "Debian",
          "Alpine",
        ],
      },
      package: { type: "string", minLength: 1 },
      version: { type: "string", minLength: 1 },
    },
    required: ["ecosystem", "package"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      vulnerabilities: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            summary: { type: "string" },
            aliases: { type: "array", items: { type: "string" } },
            severity: { type: "string" },
            published_at: { type: "string" },
            modified_at: { type: "string" },
            references: { type: "array", items: { type: "string" } },
          },
          required: ["id"],
        },
      },
    },
    required: ["vulnerabilities"],
  },
  examples: [
    { input: { ecosystem: "npm", package: "lodash", version: "4.17.20" } },
  ],
};
