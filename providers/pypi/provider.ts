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

// PyPI (Python Package Index) exposes public JSON package metadata at `pypi.org/pypi/{package}/json`
// with no API key required, so operations are `anonymous`.

const ORIGIN = "https://pypi.org";

const getPackage: OperationDefinition = {
  name: "get-package",
  meta: {
    summary: "Get metadata for a Python package on PyPI",
    description:
      "Fetches package metadata from `pypi.org/pypi/{package}/json`, including latest version, summary, license, project URLs, Python requirement, and latest release timestamp.",
  },
  examples: [{ input: { path: { package: "httpx" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      package: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9._-]+$",
      },
    },
  }),
  output: {
    type: "object",
    properties: {
      info: { type: "object" },
    },
    required: ["info"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/pypi/{package}/json",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "packages.get",
    input: (asked) => {
      if (asked.ecosystem !== "pypi") {
        return decline("PyPI only serves the pypi ecosystem", "ecosystem");
      }
      return { path: { package: String(asked.name) } };
    },
    output: ({ response }) => {
      const info = at(response.body, "info");
      const urls = at(info, "project_urls");
      const license =
        textOf(at(info, "license_expression")) ?? textOf(at(info, "license"));
      const homepage =
        textOf(at(info, "home_page")) ??
        textOf(at(urls, "Homepage")) ??
        textOf(at(urls, "Documentation"));
      const repoUrl =
        textOf(at(urls, "Source")) ??
        textOf(at(urls, "Repository")) ??
        textOf(at(urls, "GitHub"));
      const publishedAt = textOf(
        at(response.body, "urls", 0, "upload_time_iso_8601"),
      );
      const description = textOf(at(info, "summary"));
      return {
        ecosystem: "pypi",
        name: textOf(at(info, "name")) ?? "",
        version: textOf(at(info, "version")) ?? "",
        ...(description === undefined ? {} : { description }),
        ...(license === undefined ? {} : { license }),
        ...(homepage === undefined ? {} : { homepage }),
        ...(repoUrl === undefined ? {} : { repository_url: repoUrl }),
        ...(publishedAt === undefined ? {} : { published_at: publishedAt }),
      };
    },
  },
};

export const pypi: ProviderDefinition = {
  name: "pypi",
  hosts: [ORIGIN],
  meta: {
    title: "PyPI",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Official Python Package Index: package versions, summaries, licenses, Python compatibility, and source URLs.",
    homepage: "https://pypi.org/",
    documentation: "https://docs.pypi.org/api/json/",
    ask: [
      {
        say: "Look up the latest version and license of httpx on PyPI.",
        operation: "get-package",
        sample: sampleOf(getPackageFixture, ["info"]),
        reply:
          "`httpx` latest metadata on PyPI including version, license, summary, and source repository URL.",
      },
    ],
  },
  operations: [getPackage],
};
