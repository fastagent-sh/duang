import {
  type Answered,
  at,
  type CapabilityMapping,
  Declined,
  type Fields,
  filled,
  type Json,
  type JsonOut,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";

// Every SerpApi engine is the same request: GET /search.json, told which engine by `engine=` in
// the query. What differs is the engine's own parameters and the list its answer is made of. So
// an operation of an engine is described by those, and this builds the rest, the same for all.

/** Every 2xx search (including an empty result set) counts as one search; errors count none. */
export const SEARCH_USAGE: UsageDefinition = {
  meters: {
    searches: {
      estimate: () => 1,
      count: ({ response }) =>
        response.status >= 200 && response.status < 300 ? 1 : 0,
    },
  },
};

/** The parameters that are not an engine's own: the Google domain and the cache. */
export const NO_CACHE = { no_cache: { type: "boolean" } } as const;

export interface EngineSpec {
  readonly name: string;
  /** SerpApi's name for the engine, such as `google_maps`. */
  readonly engine: string;
  /** Other query parameters that choose what this operation is, such as `type=search`. */
  readonly fixed?: Readonly<Record<string, string>>;
  readonly summary: string;
  readonly description: string;
  readonly notes?: readonly string[];
  /** Inputs of the engine's parameters. */
  readonly examples: readonly { readonly input: Fields }[];
  /** The capability this operation serves: its name, the engine's parameters from its input, and its output. */
  readonly capability?: {
    readonly name: string;
    readonly input: (
      asked: Fields,
    ) => Readonly<Record<string, JsonOut>> | Declined;
    readonly output: CapabilityMapping["output"];
  };
  /** The engine's own parameters, each sent under its own name. */
  readonly properties: Readonly<Record<string, Json>>;
  readonly required?: readonly string[];
  /** Keywords of the input schema beyond its properties, such as `oneOf`. */
  readonly rules?: Readonly<Record<string, Json>>;
  /** The key of the answer that holds what was found, and what each of it must have. */
  readonly results?: {
    readonly key: string;
    readonly kind: "array" | "object";
    readonly item?: Json;
  };
  /** How the next page asks: the field it moves and by how much, or the token the answer gives. */
  readonly pagination?:
    | {
        readonly by: string;
        readonly step: number;
        /** What the field is on the first page, where it is not given: 0 unless this says. */
        readonly first?: number;
        /** Whether there is a page after this one; by default, whether SerpApi offers one. */
        readonly more?: (answered: Answered) => boolean;
      }
    | { readonly token: string };
}

/** The sign of a miss: SerpApi says so in `error`, under a 200, with nothing found. Empty searches still count as one search. */
function miss(key: string): NoResultRule {
  return {
    when: ({ response }) =>
      response.status === 200 &&
      !filled(at(response.body, key)) &&
      filled(at(response.body, "error")),
    billed: true,
  };
}

/** Whether SerpApi offers a page after this one. */
const offered = ({ response }: Answered): boolean =>
  filled(at(response.body, "serpapi_pagination", "next"));

function pages(
  pagination: NonNullable<EngineSpec["pagination"]>,
): PaginationDefinition {
  if ("token" in pagination) {
    const { token } = pagination;
    return {
      next: ({ input, response }) => {
        const value = at(response.body, "serpapi_pagination", token);
        return value === undefined || value === null
          ? null
          : { query: { ...input.query, [token]: value } };
      },
    };
  }
  const { by, step, first = 0, more = offered } = pagination;
  return {
    next: (answered) => {
      const { query } = answered.input;
      const from = query[by];
      return more(answered)
        ? {
            query: {
              ...query,
              [by]: (typeof from === "number" ? from : first) + step,
            },
          }
        : null;
    },
  };
}

export function engineOperation(spec: EngineSpec): OperationDefinition {
  const properties = { ...spec.properties, ...NO_CACHE };
  const { results, pagination, capability } = spec;
  const operation: OperationDefinition = {
    name: spec.name,
    meta: {
      summary: spec.summary,
      description: spec.description,
      notes: [
        "SerpApi counts a search against the team's own plan, unless the same search was made within the last hour: that is served from its cache for free. `no_cache` forces a fresh search.",
        ...(spec.notes ?? []),
      ],
    },
    examples: spec.examples.map((example) => ({
      input: { query: example.input },
    })),
    effect: "read",
    usage: SEARCH_USAGE,
    ...(capability === undefined
      ? {}
      : {
          capability: {
            name: capability.name,
            input: (asked) => {
              const query = capability.input(asked);
              return query instanceof Declined ? query : { query };
            },
            output: capability.output,
          },
        }),
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties,
          ...(spec.required === undefined
            ? {}
            : { required: [...spec.required] }),
          ...spec.rules,
        },
      },
      ...(spec.required === undefined && spec.rules === undefined
        ? {}
        : { required: ["query"] }),
      additionalProperties: false,
    },
    ...(results === undefined ? {} : { noResult: miss(results.key) }),
    ...(pagination === undefined ? {} : { pagination: pages(pagination) }),
    ...(results === undefined
      ? {}
      : {
          output: {
            type: "object",
            properties: {
              [results.key]:
                results.kind === "array"
                  ? { type: "array", items: results.item ?? { type: "object" } }
                  : (results.item ?? { type: "object" }),
            },
            required: [results.key],
          },
        }),
    request: {
      method: "GET",
      path: "/search.json",
      query: { engine: spec.engine, ...spec.fixed },
    },
  };
  return operation;
}
