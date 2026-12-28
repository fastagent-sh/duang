// Writes the operations of providers/dataforseo that are not written by hand, from the OpenAPI
// document that DataForSEO publishes.
//
//   bun providers/dataforseo/generate.ts && bunx biome check --write providers/dataforseo
//
// The document is `dataforseo/OpenApiDocumentation`, the one that describes the whole API (the
// smaller documents of `dataforseo/open-ai-actions` are for ChatGPT and name the `.ai` endpoints,
// whose answers are not the envelope the rest are). It is read as a team's own import of it is:
// what is written, in generated/, is each operation as data, which `provider.ts` turns into
// operations. The search volume and the keyword ideas of Google are written by hand in
// provider.ts, with the examples and the capabilities they serve, and are left out here.
//
// An operation is named for its path, without `/v3`, since the document's ids repeat from one
// product to the next (`IdList` is in each of them). Each product is listed by its own name, and
// each of the large ones by the search engine, the store or the data it is about. The endpoints
// that are only called with `live` answer at once; the ones that are posted as a task and read
// later (`task_post`, `tasks_ready`, `task_get`) are here too, as DataForSEO has them: a task is
// posted, charged, and read by its own id. Left out, and written in generated/skipped.ts, are what
// is the account's own (its balance and limits) and the resending of a webhook.
import { parse } from "yaml";
import { generate } from "../generate-openapi";

const URL =
  "https://raw.githubusercontent.com/dataforseo/OpenApiDocumentation/master/openapi_specification.yaml";

const response = await fetch(URL);
if (!response.ok) throw new Error(`${URL}: ${response.status}`);
const document = parse(await response.text()) as unknown;

/** The two that are written by hand. */
const HAND_WRITTEN = new Set([
  "/v3/keywords_data/google_ads/search_volume/live",
  "/v3/dataforseo_labs/google/keyword_ideas/live",
]);

const PRODUCTS: Record<string, string> = {
  serp: "SERP",
  keywords_data: "Keywords Data",
  dataforseo_labs: "Labs",
  backlinks: "Backlinks",
  on_page: "On-Page",
  domain_analytics: "Domain Analytics",
  content_analysis: "Content Analysis",
  ai_optimization: "AI Optimization",
  merchant: "Merchant",
  app_data: "App Data",
  business_data: "Business Data",
  appendix: "Appendix",
};

/** What an endpoint is about, after its product: the engine or the store, or else the product. */
const SUBJECTS: Record<string, string> = {
  google: "Google",
  bing: "Bing",
  youtube: "YouTube",
  yahoo: "Yahoo",
  baidu: "Baidu",
  naver: "Naver",
  seznam: "Seznam",
  amazon: "Amazon",
  apple: "Apple",
  google_ads: "Google Ads",
  google_trends: "Google Trends",
  dataforseo_trends: "Trends",
  clickstream_data: "Clickstream",
  technologies: "Technologies",
  whois: "Whois",
  chat_gpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  perplexity: "Perplexity",
  llm_mentions: "LLM Mentions",
  ai_keyword_data: "AI Keywords",
  business_listings: "Business Listings",
  trustpilot: "Trustpilot",
  tripadvisor: "Tripadvisor",
  lighthouse: "Lighthouse",
};

/** The stores of App Data are the stores, which are not the search engines of the same name. */
const STORES: Record<string, string> = {
  "app_data/google": "Google Play",
  "app_data/apple": "App Store",
  "dataforseo_labs/apple": "App Store",
};

/**
 * The id of an operation: its path, said in words. The id of a task, which is at the end of the
 * path of each one that reads a task, is not said; another parameter is, since the locations of
 * a country have the path of the locations with it.
 */
const idOf = (path: string): string =>
  path
    .replace(/^\/v3\//, "")
    .replace(/\/\{id\}$/, "")
    .replace(/\{([^}]*)\}/g, "$1")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

/**
 * The text of a description as it reads in a page: the document writes them in HTML, with `<br>`
 * for a line and `<em>` or `<code>` around a word, and some are nothing but zero-width spaces.
 */
function plain(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** Every `description` of the document, made plain. */
function cleaned(node: unknown): void {
  if (Array.isArray(node)) {
    for (const one of node) cleaned(one);
  } else if (typeof node === "object" && node !== null) {
    const holder = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(holder))
      if (key === "description" && typeof value === "string")
        holder[key] = plain(value);
      else cleaned(value);
  }
}
cleaned(document);

/**
 * The endpoints that are not about data: the ones that read a task that was posted, and the lists
 * that a request is made from (the locations, the languages, the filters). There is one of each
 * for nearly every engine, so they are as many as the endpoints that answer, and what is said of
 * them is what they are, without the engine, which their address has.
 */
const HELPERS: readonly [RegExp, string][] = [
  [/\/task_get(\/|$)/, "task result"],
  [/\/tasks_ready$/, "ready tasks"],
  [/\/tasks_fixed$/, "fixed tasks"],
  [/\/id_list$/, "task ids"],
  [/\/errors$/, "failed tasks"],
  [/\/locations_and_languages$/, "locations and languages"],
  [/\/locations(\/\{country\})?$/, "locations"],
  [/\/languages$/, "languages"],
  [/\/available_filters$/, "filters"],
  [/\/categories$/, "categories"],
];

/** The start of a description, to the end of a sentence, in at most this many characters. */
const DESCRIPTION_MAX = 240;
function shortened(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= DESCRIPTION_MAX) return flat;
  const cut = flat.slice(0, DESCRIPTION_MAX);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "));
  return end > 60
    ? cut.slice(0, end + 1)
    : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** What an endpoint is, from its path: the product, what it is about, and how it is asked. */
function titleOf(path: string): string {
  const [, , product, ...rest] = path.replace(/\/\{[^}]*\}/g, "").split("/");
  const named = rest.map(
    (part, at) =>
      (at === 0
        ? (STORES[`${product}/${part}`] ?? SUBJECTS[part])
        : undefined) ?? part.replace(/_/g, " "),
  );
  const by = [...path.matchAll(/\{([^}]*)\}/g)].map((one) =>
    one[1] === "id" ? "of a task" : `by ${one[1]}`,
  );
  return [PRODUCTS[product as string] ?? product, ...named, ...by].join(" ");
}

generate({
  provider: "dataforseo",
  source: "dataforseo/OpenApiDocumentation openapi_specification.yaml",
  document,
  // The summaries of the document are, for many, nothing, or the same sentence for each engine, and
  // what its descriptions open with is a claim that the API "provides top results", which every
  // endpoint makes and which a search for results would find them all by. So an endpoint's summary
  // is what its path says, and the description stays the document's.
  prepare: (operation, { path }) => {
    operation.operationId = idOf(path);
    const title = titleOf(path);
    const helper = HELPERS.find(([test]) => test.test(path));
    if (helper !== undefined) {
      operation.summary = `${PRODUCTS[path.split("/")[2] as string]} ${helper[1]}`;
      operation.description = "";
      return;
    }
    operation.summary = title;
    // Its description as the document has it is long, and says again what the parameters say.
    operation.description = shortened(String(operation.description ?? ""));
  },
  // A POST reads, but for the ones that post a task, which DataForSEO then works on and charges
  // for, and the one that stops a crawl.
  read: (name) => !/(^|-)task-post(-|$)|force-stop/.test(name),
  place: (found) => {
    if (HAND_WRITTEN.has(found.path)) return { skip: "Written by hand" };
    const [, , product, subject] = found.path.split("/");
    if (product === "appendix")
      return {
        skip: "It is about the account's own balance, limits or webhooks",
      };
    const name = PRODUCTS[product as string];
    if (name === undefined) return { skip: "A product that is not known" };
    const about =
      STORES[`${product}/${subject}`] ?? SUBJECTS[subject as string];
    // The helpers of a product are together, so that each engine is the group of what answers.
    if (HELPERS.some(([test]) => test.test(found.path)))
      return `${name} tasks and lists`;
    return about === undefined ? name : `${name} ${about}`;
  },
  rename: (found) => idOf(found.path),
});
