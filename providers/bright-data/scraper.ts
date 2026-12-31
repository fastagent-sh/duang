import type {
  Json,
  JsonSchema,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";

/**
 * One of Bright Data's pre-built scrapers, as its page of the documentation describes it (see
 * generate.ts, which writes them to generated/scrapers.ts): which scraper it is, what an item of
 * its input has, and an input that Bright Data gives for it.
 */
export interface Scraper {
  /** The page's name, which is what the operation is called. */
  readonly name: string;
  /** What the scraper is about, which is what it is listed under. */
  readonly group: string;
  /** The page's title, as a person would ask for it. */
  readonly title: string;
  /** The page's own sentence of what it does. */
  readonly description: string;
  /** `gd_...`, which tells Bright Data which scraper to run. */
  readonly datasetId: string;
  /** `discover_new`, for a scraper that finds what to collect and is not given it. */
  readonly type?: string;
  /** How such a scraper looks: `keyword`, `url`, `user_name` and so on. */
  readonly discoverBy?: string;
  /**
   * The ways that the same scraper discovers what to collect, as the other pages of the
   * documentation have them. They are not operations of their own: a request that discovers has
   * this scraper's address with a `type` and a `discover_by` added, which the engine cannot tell
   * from the request of this operation, so `scrape` is what runs them.
   */
  readonly discovers?: readonly {
    readonly discoverBy: string;
    readonly title: string;
  }[];
  /** What an item of the input has, by name, as the page says it. */
  readonly properties: Readonly<
    Record<string, { readonly type?: string; readonly description: string }>
  >;
  readonly required: readonly string[];
  /** The items of an input that the page gives. */
  readonly example: readonly Json[];
}

/** What the types a page names are in a schema; a type that is not one of these is left open. */
const TYPES: Record<string, Exclude<JsonSchema, boolean>> = {
  string: { type: "string" },
  boolean: { type: "boolean" },
  number: { type: "number" },
  integer: { type: "integer" },
  "string[]": { type: "array", items: { type: "string" } },
};

/** The operation that runs one scraper and answers with its records, for a run under a minute. */
export function scraperOperation(scraper: Scraper): OperationDefinition {
  const properties: Record<string, JsonSchema> = {};
  for (const [name, one] of Object.entries(scraper.properties))
    properties[name] = {
      ...(one.type === undefined ? {} : (TYPES[one.type] ?? {})),
      description: one.description,
    };
  // The documented example includes this switch; the run is priced by records.
  if (scraper.name === "chatgpt-search-by-prompt")
    properties.web_search = { type: "boolean" };
  const discover = scraper.type === "discover_new";
  return {
    name: scraper.name,
    meta: {
      summary: scraper.title,
      description: `${scraper.description} Runs the Bright Data scraper \`${scraper.datasetId}\` with the \`input\` it takes, one object for each ${discover ? "search" : "page"} to collect, and answers with its records as a JSON array. A run that takes more than a minute answers 202 with a \`snapshot_id\` instead: follow it with \`scrape-progress\` and \`download-scrape-snapshot\`. \`limit_per_input\` bounds the records of each input, and \`custom_output_fields\` keeps only some fields (\`url|title\`).`,
      notes: [
        "A run is charged to the team's Bright Data account at the price of the scraper, by record.",
        ...(scraper.discovers === undefined
          ? []
          : [discoverNote(scraper.datasetId, scraper.discovers)]),
      ],
      group: scraper.group,
    },
    examples: [{ input: { body: { input: [...scraper.example] } } }],
    effect: "write",
    input: parameters({
      query: {
        include_errors: {
          type: "boolean",
          description: "Include in the records what could not be collected.",
        },
      },
      body: {
        type: "object",
        properties: {
          input: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties,
              ...(scraper.required.length === 0
                ? {}
                : { required: [...scraper.required] }),
              additionalProperties: true,
            },
          },
          limit_per_input: { type: "integer", minimum: 1 },
          custom_output_fields: { type: "string", minLength: 1 },
        },
        required: ["input"],
      },
    }),
    request: {
      method: "POST",
      path: "/datasets/v3/scrape",
      // What tells this scraper from the others, which share the address, and from `scrape`.
      query: {
        dataset_id: scraper.datasetId,
        format: "json",
        ...(scraper.type === undefined ? {} : { type: scraper.type }),
        ...(scraper.discoverBy === undefined
          ? {}
          : { discover_by: scraper.discoverBy }),
      },
    },
  };
}

const NOTE_MAX = 300;

/** What `scrape` is given to discover with this scraper, as one line that fits a note. */
function discoverNote(
  datasetId: string,
  discovers: NonNullable<Scraper["discovers"]>,
): string {
  const head = `It discovers too: \`scrape\` with \`dataset_id\` \`${datasetId}\`, \`type\` \`discover_new\` and \`discover_by\` of `;
  let by = "";
  for (const one of discovers) {
    const next = `${by === "" ? "" : ", "}\`${one.discoverBy}\``;
    if (`${head}${by}${next}.`.length > NOTE_MAX) break;
    by += next;
  }
  return `${head}${by}.`;
}
