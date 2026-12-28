// Writes the operations of providers/twitterapi-io from the OpenAPI document that TwitterAPI.io
// publishes.
//
//   bun providers/twitterapi-io/generate.ts && bunx biome check --write providers/twitterapi-io
//
// The document has no tags, names or summaries, so an operation is named by its path (`user-info`),
// listed under the thing it is about (users, tweets, lists, communities), and said in the words of
// its page of the documentation, which is read for each (the page names its path). Only the reads
// of public data are written. Left out, and written in generated/skipped.ts:
// - everything that acts as an X account (logging in, posting, liking, following, direct messages,
//   media, the account's profile and its monitoring rules): each needs the account's own login
//   cookies, password or two-factor secret, which are not the team's key;
// - the credit balance of the account behind the key.
import { fetchJson, generate } from "../generate-openapi";

const URL = "https://docs.twitterapi.io/api-reference/openapi.json";
const SITE = "https://docs.twitterapi.io";

/** What each page of the documentation says of the request it is about, by its method and path. */
async function pages(): Promise<
  Map<string, { title: string; summary: string; text: string }>
> {
  const index = await (await fetch(`${SITE}/llms.txt`)).text();
  const links = [
    ...index.matchAll(
      /\(https:\/\/docs\.twitterapi\.io(\/api-reference\/endpoint\/[^)]+\.md)\)/g,
    ),
  ].map((one) => one[1] as string);
  const said = new Map<
    string,
    { title: string; summary: string; text: string }
  >();
  await Promise.all(
    links.map(async (link) => {
      const page = await (await fetch(`${SITE}${link}`)).text();
      const at = /```+yaml (get|post|put|patch|delete) (\/\S+)/i.exec(page);
      const summary = /^# (.+)\n\n> (.+)$/m.exec(page);
      if (at === null || summary === null) return;
      const body = page.slice(
        page.indexOf(summary[0]) + summary[0].length,
        page.indexOf("## OpenAPI"),
      );
      said.set(`${(at[1] as string).toUpperCase()} ${at[2]}`, {
        title: (summary[1] as string).trim(),
        summary: (summary[2] as string).trim(),
        text: body.replace(/\n{2,}/g, "\n").trim(),
      });
    }),
  );
  return said;
}

const said = await pages();
const FIRST_SENTENCE = /^(.{20,140}?\.)(?:\s|$)/;

/** The reads of the document that need a signed-in account, or are not about X's data. */
const NOT_PUBLIC = new Set([
  "/twitter/get_my_x_account_detail_v3",
  "/twitter/get_dm_history_by_user_id",
]);

function group(path: string): string {
  if (path.startsWith("/twitter/user")) return "Users";
  if (path.startsWith("/twitter/tweet")) return "Tweets";
  if (path.startsWith("/twitter/list")) return "Lists";
  if (path.startsWith("/twitter/community")) return "Communities";
  if (path.startsWith("/twitter/spaces")) return "Spaces";
  return "Other";
}

generate({
  provider: "twitterapi-io",
  source: URL,
  document: await fetchJson(URL),
  prepare: (operation, { method, path }) => {
    const page = said.get(`${method} ${path}`);
    if (page === undefined) return;
    // The first sentence of what the page says, where it says more than a line holds.
    operation.summary =
      page.summary.length <= 140 && !page.summary.endsWith("…")
        ? page.summary
        : (FIRST_SENTENCE.exec(page.summary)?.[1] ?? page.title);
    operation.description = page.text === "" ? page.summary : page.text;
  },
  place: (found) => {
    if (found.method !== "GET")
      return { skip: "It acts as an account, which needs its own login" };
    if (found.path === "/oapi/my/info")
      return { skip: "It tells the account's own credit balance" };
    if (!found.path.startsWith("/twitter/"))
      return { skip: "It is not a read of public data" };
    if (NOT_PUBLIC.has(found.path))
      return { skip: "It needs the login of an account" };
    return found.path.startsWith("/twitter/tweets") ||
      found.path === "/twitter/article"
      ? "Tweets"
      : found.path === "/twitter/trends"
        ? "Trends"
        : group(found.path);
  },
  rename: (found) =>
    found.path === "/twitter/tweets"
      ? "tweets-by-ids"
      : found.path
          .replace(/^\/twitter\//, "")
          .replace(/verifiedFollowers/, "verified-followers")
          .replace(/[/_]+/g, "-")
          .toLowerCase(),
});
