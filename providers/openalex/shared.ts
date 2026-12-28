import {
  at,
  type JsonSchema,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";

export const OPENALEX = "https://api.openalex.org";

export const meta = (
  summary: string,
  description: string,
  notes?: string[],
) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

export const select = {
  type: "string",
  pattern: "^[a-z_.]+(,[a-z_.]+)*$",
  maxLength: 500,
} as const;

export const selectNote =
  "`select` is a list of the fields to keep, joined by commas, such as `id,display_name,publication_year,cited_by_count`; without it every field comes back.";
export const filterNote =
  "`filter` is OpenAlex's own syntax: `field:value` pairs joined by commas mean AND, `|` inside a value means OR, a leading `!` means NOT, and `>` and `<` compare numbers and dates, such as `publication_year:2023,cited_by_count:>100`.";

export const groupNote =
  "`group_by` (a field, such as `type`) counts by the values of the field instead of listing, in `group_by` in place of `results`, each with `key`, `key_display_name` and `count`; add `:include_unknown` to count those with no value.";

export const list = {
  type: "object",
  properties: {
    meta: {
      type: "object",
      properties: { count: { type: "integer" } },
      required: ["count"],
    },
    results: { type: "array" },
    group_by: { type: "array" },
  },
  // A list has `results`, and a list that is grouped has `group_by` in their place.
  required: ["meta"],
} as const;

export const entity = {
  type: "object",
  properties: { id: { type: "string" } },
  required: ["id"],
} as const;

/** A list that has nothing in it is a 200 with an empty `results`, or an empty `group_by`. */
export const emptyList: NoResultRule = {
  when: ({ response }) => {
    const found = at(response.body, "results") ?? at(response.body, "group_by");
    return (
      response.status === 200 && Array.isArray(found) && found.length === 0
    );
  },
};

// OpenAlex reads a list by `page` from 1, and reaches no further than its first 10,000 results.
export const pages: PaginationDefinition = {
  next: ({ input, response }) => {
    // Groups are not read by page.
    if (at(response.body, "group_by") !== undefined) return null;
    const { query } = input;
    const page = typeof query.page === "number" ? query.page : 1;
    const perPage =
      typeof query.per_page === "number"
        ? query.per_page
        : (at(response.body, "meta", "per_page") ?? 25);
    const count = at(response.body, "meta", "count");
    return typeof count === "number" &&
      typeof perPage === "number" &&
      page * perPage < Math.min(count, 10_000)
      ? { query: { ...query, page: page + 1 } }
      : null;
  },
};

export const listProperties = {
  search: { type: "string", minLength: 1, maxLength: 500 },
  filter: { type: "string", minLength: 1, maxLength: 1000 },
  sort: { type: "string", pattern: "^[a-z_.]+(:(asc|desc))?$" },
  per_page: { type: "integer", minimum: 1, maximum: 100 },
  page: { type: "integer", minimum: 1, maximum: 10000 },
  select,
  group_by: { type: "string", pattern: "^[a-z0-9_.]+(:include_unknown)?$" },
} as const;

export function listOperation(
  name: string,
  path: string,
  noun: string,
  description: string,
  examples: NonNullable<OperationDefinition["examples"]>,
  notes: string[],
  more: Readonly<Record<string, JsonSchema>> = {},
): OperationDefinition {
  const properties = { ...listProperties, ...more };
  return {
    name,
    meta: meta(
      `${noun} that match words or a filter, with how many there are in all.`,
      description,
      notes,
    ),
    examples,
    effect: "read",
    input: parameters({ query: properties }),
    noResult: emptyList,
    pagination: pages,
    output: list,
    request: {
      method: "GET",
      path,
    },
  };
}
