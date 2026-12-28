import {
  at,
  decline,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { textOf } from "../serve";
import getPackageFixture from "./fixtures/get-package.json" with {
  type: "json",
};
import { logo } from "./logo";

// The public npm registry (`registry.npmjs.org`) serves latest package metadata anonymously and
// free of charge. Scoped packages use URL-encoded names in the path (`@scope%2Fname`).

const ORIGIN = "https://registry.npmjs.org";

function cleanRepoUrl(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  return raw.replace(/^git\+/, "").replace(/\.git$/, "");
}

const getLatestPackage: OperationDefinition = {
  name: "get-package-latest",
  meta: {
    summary: "Get the latest published metadata for an npm package",
    description:
      "Fetches the `latest` dist-tag manifest from `registry.npmjs.org/{package}/latest`, returning version, description, license, homepage, repository, and dependencies.",
  },
  examples: [{ input: { path: { package: "hono" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      package: { type: "string", minLength: 1 },
    },
  }),
  output: {
    type: "object",
    properties: {
      name: { type: "string" },
      version: { type: "string" },
    },
    required: ["name", "version"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/{package}/latest",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "packages.get",
    input: (asked) => {
      if (asked.ecosystem !== "npm") {
        return decline(
          "npm registry only serves the npm ecosystem",
          "ecosystem",
        );
      }
      return { path: { package: String(asked.name) } };
    },
    output: ({ response }) => {
      const repoUrl = cleanRepoUrl(
        textOf(at(response.body, "repository", "url")) ??
          textOf(at(response.body, "repository")),
      );
      return {
        ecosystem: "npm",
        name: textOf(at(response.body, "name")) ?? "",
        version: textOf(at(response.body, "version")) ?? "",
        ...(textOf(at(response.body, "description")) === undefined
          ? {}
          : { description: textOf(at(response.body, "description")) }),
        ...(textOf(at(response.body, "license")) === undefined
          ? {}
          : { license: textOf(at(response.body, "license")) }),
        ...(textOf(at(response.body, "homepage")) === undefined
          ? {}
          : { homepage: textOf(at(response.body, "homepage")) }),
        ...(repoUrl === undefined ? {} : { repository_url: repoUrl }),
      };
    },
  },
};

export const npmRegistry: ProviderDefinition = {
  name: "npm-registry",
  hosts: [ORIGIN],
  meta: {
    title: "npm Registry",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Official JavaScript and TypeScript package registry: latest versions, licenses, repositories, and dependency manifests.",
    homepage: "https://www.npmjs.com/",
    documentation:
      "https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md",
    ask: [
      {
        say: "What is the latest version and license of the hono npm package?",
        operation: "get-package-latest",
        sample: sampleOf(getPackageFixture, ["name", "version", "license"]),
        reply:
          "`hono` latest version metadata from npm including license, homepage, and repository URL.",
      },
    ],
  },
  operations: [getLatestPackage],
};
