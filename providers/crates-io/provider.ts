import {
  at,
  decline,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { textOf, wholeOf } from "../serve";
import getCrateFixture from "./fixtures/get-crate.json" with { type: "json" };
import { logo } from "./logo";

// crates.io is the official Rust package registry. Its public API requires an identifying
// `User-Agent` header under its crawler policy and no API key, so operations are `anonymous`.

const ORIGIN = "https://crates.io";

const getCrate: OperationDefinition = {
  name: "get-crate",
  meta: {
    summary: "Get metadata for a Rust crate on crates.io",
    description:
      "Fetches crate metadata from `crates.io/api/v1/crates/{crate}`, including latest stable version, description, license, downloads, homepage, and repository URL.",
  },
  examples: [{ input: { path: { crate: "serde" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      crate: {
        type: "string",
        minLength: 1,
        pattern: "^[A-Za-z0-9_-]+$",
      },
    },
  }),
  output: {
    type: "object",
    properties: {
      crate: { type: "object" },
    },
    required: ["crate"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/api/v1/crates/{crate}",
    headers: {
      accept: "application/json",
      "user-agent": "duang/1.0 (https://duang.ai)",
    },
  },
  capability: {
    name: "packages.get",
    input: (asked) => {
      if (asked.ecosystem !== "cargo") {
        return decline(
          "crates.io only serves the cargo ecosystem",
          "ecosystem",
        );
      }
      return { path: { crate: String(asked.name) } };
    },
    output: ({ response }) => {
      const crate = at(response.body, "crate");
      const latestVer = at(response.body, "versions", 0);
      const version =
        textOf(at(crate, "max_stable_version")) ??
        textOf(at(crate, "newest_version")) ??
        textOf(at(latestVer, "num")) ??
        "";
      const description = textOf(at(crate, "description"));
      const license = textOf(at(latestVer, "license"));
      const homepage = textOf(at(crate, "homepage"));
      const repoUrl = textOf(at(crate, "repository"));
      const downloads = wholeOf(at(crate, "downloads"));
      const publishedAt =
        textOf(at(latestVer, "created_at")) ?? textOf(at(crate, "updated_at"));
      return {
        ecosystem: "cargo",
        name: textOf(at(crate, "name")) ?? "",
        version,
        ...(description === undefined ? {} : { description }),
        ...(license === undefined ? {} : { license }),
        ...(homepage === undefined ? {} : { homepage }),
        ...(repoUrl === undefined ? {} : { repository_url: repoUrl }),
        ...(downloads === undefined ? {} : { downloads }),
        ...(publishedAt === undefined ? {} : { published_at: publishedAt }),
      };
    },
  },
};

export const cratesIo: ProviderDefinition = {
  name: "crates-io",
  hosts: [ORIGIN],
  meta: {
    title: "crates.io",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Official Rust crate registry: latest stable versions, download counts, licenses, and repository links.",
    homepage: "https://crates.io/",
    documentation: "https://crates.io/data-access",
    ask: [
      {
        say: "Get the latest version and download count of serde on crates.io.",
        operation: "get-crate",
        sample: sampleOf(getCrateFixture, ["crate"]),
        reply:
          "`serde` metadata on crates.io with latest stable version, license, total downloads, and repository URL.",
      },
    ],
  },
  operations: [getCrate],
};
