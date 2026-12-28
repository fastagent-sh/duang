import { at, type OperationDefinition } from "@duang-ai/engine/definition";
import { namesOf } from "../serve";
import { engineOperation } from "./engine";

export const suggestOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "autocomplete",
    engine: "google_autocomplete",
    summary: "What Google suggests as a query is typed, as JSON.",
    description:
      "Returns the completions Google offers for the start of a query, each with its type and a relevance score. Give `gl` and `hl` for the country and the language; `cp` is where the cursor is in the query, counted from 0, and the end of it when left out. A useful way to find what people ask around a topic.",
    examples: [
      { input: { q: "how to brew" } },
      { input: { q: "kaffee", gl: "de", hl: "de" } },
    ],
    capability: {
      name: "google.autocomplete.suggest",
      input: (asked) => ({
        q: asked.query,
        gl: asked.country,
        hl: asked.language,
      }),
      output: ({ response }) => ({
        suggestions: namesOf(at(response.body, "suggestions"), "value"),
      }),
    },
    properties: {
      q: { type: "string", minLength: 1 },
      gl: { type: "string", minLength: 2, maxLength: 2 },
      hl: { type: "string", minLength: 2, maxLength: 5 },
      cp: { type: "integer", minimum: 0 },
    },
    required: ["q"],
    results: {
      key: "suggestions",
      kind: "array",
      item: {
        type: "object",
        properties: {
          value: { type: "string" },
          relevance: { type: "integer" },
        },
        required: ["value"],
      },
    },
  }),
];
