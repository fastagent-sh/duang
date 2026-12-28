import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Artificial Analysis publishes independent measurements of AI models: benchmark scores, prices,
// and the speed of the providers that serve them, for language models, and the arena rankings of
// image, video, speech and music models. It is served only by a team's own connection: there is
// no `usage` yet, so nothing of it is metered or sold. Its API has three tiers, and a key reaches
// the operations of its own: the Free tier has the `-free` list of each family, the Pro tier the
// full lists and the detail of a model, and the Commercial tier the data by provider.
//
// The operations are the API's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. All of them read.
//
// Written from the document: nothing here has been checked against the API with a key. A key that
// it does not know is HTTP 401, which the engine reads as a refused credential by default. 403 is
// an operation of a higher tier than the key's, and is not the connection's to mend, so it is the
// provider's rejection; 429 is the daily limit of the tier, which the engine reads as the rate
// limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const artificialAnalysis: ProviderDefinition = {
  name: "artificial-analysis",
  meta: {
    title: "Artificial Analysis",
    topics: ["analytics"],
    kind: "data",
    logo,
    summary:
      "Independent AI model benchmarks, prices and speed, and arena rankings for image, video, speech and music models.",
    homepage: "https://artificialanalysis.ai",
    documentation: "https://artificialanalysis.ai/data-api/docs",
    ask: [
      {
        say: "Which language model gives the best intelligence score for the price right now?",
        operation: "get-language-models",
      },
      {
        say: "How fast is Claude compared with GPT for output tokens per second?",
        operation: "get-language-model-by-slug",
      },
      {
        say: "Which text-to-image models lead the arena?",
        operation: "get-text-to-image-arena",
      },
    ],
    limits: [
      "A key reaches the operations of its tier: a Free key only the `-free` lists, a Pro key not the data by provider, which takes a Commercial key. A higher operation is refused with 403.",
      "A tier has a daily quota shared by the user or the organization, in a fixed 24-hour window: 100 requests for Free, 500 for Pro.",
      "The terms require attribution: data shown or shared must credit Artificial Analysis as the source.",
      "It does not reach the CritPt grading, which is for approved labs.",
    ],
    keySource: {
      url: "https://artificialanalysis.ai/api-key-management-redirect",
      steps: [
        "Sign in to Artificial Analysis and open API key management.",
        "Create a key and copy it.",
      ],
    },
  },
  hosts: ["https://artificialanalysis.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "x-api-key", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
