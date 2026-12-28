import {
  at,
  type FailureRule,
  type InputData,
  type InputSchema,
  type Json,
  type JsonSchema,
  type NoResultRule,
  type PaginationDefinition,
  type ProviderResponse,
} from "@duang-ai/engine/definition";

export const FRED = "https://api.stlouisfed.org";

export const meta = (
  summary: string,
  description: string,
  notes?: string[],
) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

export const seriesId = {
  type: "string",
  pattern: "^[A-Za-z0-9_.-]{1,50}$",
} as const;
export const categoryId = { type: "integer", minimum: 0 } as const;
export const date = { type: "string", format: "date" } as const;

/** What FRED says in a 400, which is its answer to everything that is wrong with a request. */
function messageOf(response: ProviderResponse): string {
  const message = at(response.body, "error_message");
  return response.status === 400 && typeof message === "string" ? message : "";
}

// A key that is not given or not registered is the credential, which a person can mend.
export const failure: FailureRule = ({ response }) =>
  /variable api_key/i.test(messageOf(response))
    ? "credential_refused"
    : undefined;

/** A series or a category that does not exist, which FRED says in the message of a 400. */
export const doesNotExist: NoResultRule = {
  when: ({ response }) => /does not exist/i.test(messageOf(response)),
};

/** A list with nothing in it, under the name that FRED gives the list. */
export const emptyList = (name: string): NoResultRule => ({
  when: ({ response }) => {
    const list = at(response.body, name);
    return response.status === 200 && Array.isArray(list) && list.length === 0;
  },
});

// FRED reads a list by `offset` and gives `count`, the number of them in all.
export const offsets = (step: number): PaginationDefinition => ({
  next: ({ input, response }) => {
    const { query } = input;
    const size =
      typeof query.limit === "number"
        ? query.limit
        : (at(response.body, "limit") ?? step);
    const next =
      (typeof query.offset === "number" ? query.offset : 0) + Number(size);
    const count = at(response.body, "count");
    return typeof count === "number" && next < count
      ? { query: { ...query, offset: next } }
      : null;
  },
});

export const sortOrder = { enum: ["asc", "desc"] } as const;

/**
 * The input of a FRED request: its query parameters, with `file_type=json`, without which FRED
 * answers in XML.
 */
export function fredInput(query: {
  readonly properties: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly dependentRequired?: Readonly<Record<string, readonly string[]>>;
}): InputSchema {
  return {
    type: "object",
    properties: {
      query: {
        type: "object",
        properties: { file_type: { const: "json" }, ...query.properties },
        required: ["file_type", ...(query.required ?? [])],
        ...(query.dependentRequired === undefined
          ? {}
          : {
              dependentRequired: Object.fromEntries(
                Object.entries(query.dependentRequired).map(([name, more]) => [
                  name,
                  [...more],
                ]),
              ),
            }),
      },
    },
    required: ["query"],
    additionalProperties: false,
  };
}

/** An input of a FRED request, from its query parameters. */
export const fredExample = (
  query: Readonly<Record<string, Json>>,
): InputData => ({ query: { file_type: "json", ...query } });

export const SEARCH_ORDER = [
  "search_rank",
  "series_id",
  "title",
  "units",
  "frequency",
  "seasonal_adjustment",
  "last_updated",
  "observation_start",
  "observation_end",
  "popularity",
  "group_popularity",
] as const;
export const SERIES_ORDER = SEARCH_ORDER.filter(
  (name) => name !== "search_rank",
);
