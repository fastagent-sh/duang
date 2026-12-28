import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every open-source package registry has in common: an ecosystem and package name in, and
// normalized latest version, description, license, homepage, repository URL, and downloads out.
export const packagesGet: CapabilityDefinition = {
  name: "packages.get",
  meta: {
    title: "Get open-source package metadata",
    topics: ["code"],
    subject: "packages",
    summary:
      "Fetch latest version, license, description, repository URL, and downloads for an npm, PyPI, or Cargo package.",
    description:
      "Asks the registry matching `ecosystem` (`npm`, `pypi`, or `cargo`) for package `name`. Other registries decline automatically so the right official registry answers. Returns `ecosystem`, `name`, `version`, and where available `description`, `license`, `homepage`, `repository_url`, `downloads` and `published_at`. An unknown package ends with no result.",
    notes: [
      "Pair with `security.vulnerabilities.search` to audit a package version for known CVEs and GHSAs.",
    ],
  },
  input: {
    type: "object",
    properties: {
      ecosystem: {
        type: "string",
        enum: ["npm", "pypi", "cargo"],
      },
      name: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9@._/-]+$",
      },
    },
    required: ["ecosystem", "name"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      ecosystem: { type: "string" },
      name: { type: "string" },
      version: { type: "string" },
      description: { type: "string" },
      license: { type: "string" },
      homepage: { type: "string" },
      repository_url: { type: "string" },
      downloads: { type: "integer" },
      published_at: { type: "string" },
    },
    required: ["ecosystem", "name", "version"],
  },
  examples: [
    { input: { ecosystem: "npm", name: "hono" } },
    { input: { ecosystem: "pypi", name: "httpx" } },
    { input: { ecosystem: "cargo", name: "serde" } },
  ],
};
