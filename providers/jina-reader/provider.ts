import {
  at,
  filled,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import readFixture from "./fixtures/read.json" with { type: "json" };
import { logo } from "./logo";
import { keyed, open, readNotes, readProperties } from "./more";

// Jina Reader turns a web page into text for a model: the page's main content as markdown, without
// its navigation, ads or scripts. It reads pages that need a browser to render. Reader answers an
// address without a key too, but holds it to 20 requests a minute, and a deployment's requests all
// come from one address, so a busy team would meet that limit at once. `read` therefore takes a
// key, which Jina gives away with 10 million free tokens and which lifts the limit to 500 requests
// a minute, and is charged by the tokens of what it returns. The rest of what Jina serves (web search, embeddings,
// reranking, classifying, batch jobs, chunking, the list of models) is in more.ts.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). With `Accept:
// application/json` the answer is `{ code, status, data }`, where `data` has the page's `title`,
// `url`, `description` and its `content` as markdown. A page it cannot reach (a host that does not
// resolve, for one) is a 422 with the name `SubmittedDataMalformedError`, which is the miss.
const READER = "https://r.jina.ai";

// Reader says what it took in the answer: `data.usage.tokens`, the tokens of the content it
// returned (also in `meta.usage.tokens`), whether or not the request had a key (recorded). A
// request that fails says nothing of tokens and is not billed. What a request may take is not bounded by what it asks, unless
// it gives `tokenBudget`, which fails a request that would go beyond it; without one the hold is
// the tokens of a very long page, 200,000, and a page of more is charged what it took, which is
// more than was held.
const HELD_TOKENS = 200_000;

const READ_USAGE: UsageDefinition = {
  meters: {
    tokens: {
      estimate: (input) => {
        const budget = at(input.body, "tokenBudget");
        return typeof budget === "number" ? budget : HELD_TOKENS;
      },
      count: ({ response }) => {
        const tokens =
          at(response.body, "data", "usage", "tokens") ??
          at(response.body, "meta", "usage", "tokens");
        return typeof tokens === "number" ? tokens : null;
      },
    },
  },
};

export const jinaReader: ProviderDefinition = {
  name: "jina-reader",
  meta: {
    title: "Jina Reader",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Read any web page as clean markdown, and search, embed and rerank, with a Jina key.",
    homepage: "https://jina.ai/reader",
    documentation: "https://r.jina.ai",
    ask: [
      {
        say: "Read https://example.com and tell me what it says.",
        operation: "read",
        sample: sampleOf(readFixture),
        reply:
          "**Example Domain** (`https://example.com/`)\n\nIt says the domain is for use in documentation examples without needing permission, is not a service, and should not be relied on for testing or monitoring purposes (repeated in several languages), with a link to `https://iana.org/help/example-domains`.",
      },
    ],
    limits: [
      "It reads a page as a visitor without an account would see it: a page behind a login comes back as its login page.",
      "Reading, search, embeddings, reranking, classifying and batch jobs need a Jina key, which has 10 million free tokens; chunking and the list of models need none.",
      "DeepSearch, which streams for minutes, is not served.",
    ],
    keySource: {
      url: "https://jina.ai/api-dashboard/key-manager",
      steps: [
        "Sign in at jina.ai and open the API dashboard.",
        "Copy your API key from the key manager.",
      ],
    },
  },
  hosts: [
    READER,
    "https://s.jina.ai",
    "https://api.jina.ai",
    "https://segment.jina.ai",
  ],
  headers: { Accept: "application/json" },
  // In a header, which Jina's services read a key from. The operations that are `anonymous` do not
  // take it.
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    {
      name: "read",
      meta: {
        summary: "Read a web page as markdown.",
        description:
          "Returns `data` with the page's `title`, `url` (the address asked for), `finalUrl` (where it ended up after redirects), `description` and `content`, the page's main content as markdown. `url` is a full address that starts with `http://` or `https://`. A page that cannot be reached, or has no content, is not an error: the call ends with no result.",
        notes: [
          "The tokens of the content it returns are charged to the team's Jina key; `tokenBudget` fails a request that would take more.",
          "A long page is a long answer: duang returns at most 8 MiB.",
          ...readNotes,
        ],
      },
      examples: [
        { input: { body: { url: "https://example.com" } } },
        {
          input: {
            body: { url: "https://en.wikipedia.org/wiki/Web_scraping" },
          },
        },
      ],
      effect: "read",
      usage: READ_USAGE,
      input: parameters({
        body: { type: "object", properties: readProperties, required: ["url"] },
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({ body: { url: asked.url } }),
        output: ({ response }) => ({
          content: at(response.body, "data", "content"),
        }),
      },
      noResult: {
        when: ({ response }) =>
          (response.status === 200 &&
            !filled(at(response.body, "data", "content"))) ||
          (response.status === 422 &&
            at(response.body, "name") === "SubmittedDataMalformedError"),
      },
      output: {
        type: "object",
        properties: {
          data: {
            type: "object",
            properties: {
              title: { type: "string" },
              url: { type: "string" },
              content: { type: "string" },
            },
            required: ["content"],
          },
        },
        required: ["data"],
      },
      request: {
        method: "POST",
        path: "/",
      },
    },
    ...keyed,
    ...open,
  ],
};
