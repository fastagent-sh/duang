import {
  type AsyncDefinition,
  at,
  type CapabilityMapping,
  filled,
  type Input,
  type Json,
  type JsonOut,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
} from "@duang-ai/engine/definition";

/**
 * What an operation says to serve a capability: how it is asked and answered, and what a miss is.
 * The miss is the operation's whether or not it serves a capability, so it is only given where the
 * operation has none, and it is true of any call to the operation: it reads the request where what
 * it reads of the answer is only there when the request asked for it.
 */
export interface Serves {
  readonly capability: CapabilityMapping;
  readonly noResult?: NoResultRule;
  readonly async?: AsyncDefinition;
  readonly effect?: "read" | "write";
}

/**
 * The operations of a generated provider, with the capability that some of them serve, each named
 * by its operation. A name that is no operation's is a mistake, not a capability left unserved.
 */
export function serving(
  operations: readonly OperationDefinition[],
  served: Readonly<Record<string, Serves>>,
): OperationDefinition[] {
  const names = new Set(operations.map((operation) => operation.name));
  for (const name of Object.keys(served))
    if (!names.has(name)) throw new Error(`${name} is not an operation`);
  return operations.map((operation) => {
    const one = served[operation.name];
    if (one === undefined) return operation;
    if (one.noResult === undefined && operation.noResult === undefined)
      throw new Error(`${operation.name} says nothing of what no result is`);
    return {
      ...operation,
      capability: one.capability,
      ...(one.noResult === undefined ? {} : { noResult: one.noResult }),
      ...(one.async === undefined ? {} : { async: one.async }),
      ...(one.effect === undefined ? {} : { effect: one.effect }),
    };
  });
}

/**
 * The items of a list that have an address, each as it is told by a capability: the address, the
 * title and, where the provider gives one, a passage of the page. All of them, as many as the provider
 * gave: `limit` is how many a page has, and is told to the provider in the request. Rows the provider
 * gave are never cut to it, since the cursor goes on from the end of the provider's page and a row cut
 * from it is a row that no call reaches.
 *
 * `snippet` is where the provider puts its passage, under whatever name it gives it: the first of
 * them that holds text is taken, and of a list of passages the first.
 */
export function pagesOf(
  list: Json | undefined,
  field: {
    readonly url: string;
    readonly title?: string;
    readonly snippet?: readonly string[];
  },
): JsonOut {
  if (!Array.isArray(list)) return undefined;
  const pages = list.flatMap((item) => {
    const url = at(item, ...field.url.split("."));
    if (typeof url !== "string" || url === "") return [];
    const title =
      field.title === undefined
        ? undefined
        : at(item, ...field.title.split("."));
    const snippet = (field.snippet ?? [])
      .map((path) => passageOf(at(item, ...path.split("."))))
      .find((one) => one !== undefined);
    return [
      {
        url,
        title: typeof title === "string" ? title : null,
        ...(snippet === undefined ? {} : { snippet }),
      },
    ];
  });
  return pages;
}

/** A passage as text: a string with something in it, or the first such of a list. */
function passageOf(value: Json | undefined): string | undefined {
  const one = Array.isArray(value)
    ? value.find((item) => typeof item === "string" && item.trim() !== "")
    : value;
  return typeof one === "string" && one.trim() !== "" ? one : undefined;
}

/**
 * The answer is a success that has no item in the list at `path`: the list is there and empty, which
 * is nothing found. A 200 that lacks `path` altogether is the provider failing without saying so
 * (a soft error under a success status), and is read as unavailable, which may be retried.
 */
export const emptyAt = (...path: (string | number)[]): NoResultRule => ({
  when: ({ response }) =>
    response.status === 200 &&
    at(response.body, ...path) !== undefined &&
    !filled(at(response.body, ...path)),
  unreadable: ({ response }) =>
    response.status === 200 && at(response.body, ...path) === undefined,
});

/** A count a capability says is a whole number, from a provider that may give it as a decimal. */
export function whole(value: Json | undefined): number | undefined {
  return typeof value === "number" ? Math.round(value) : undefined;
}

/** A number, from a provider that gives it as text. */
export function num(value: Json | undefined): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The ticker symbol a capability was asked about, in capitals. */
export const symbolOf = (asked: Readonly<Record<string, Json>>): string =>
  String(asked.symbol).toUpperCase();

/** The currency a capability was asked to price in, in capitals: the dollar unless another was given. */
export const currencyOf = (asked: Readonly<Record<string, Json>>): string =>
  asked.currency === undefined ? "USD" : String(asked.currency).toUpperCase();

/**
 * A candle from the values a provider gives for it, in the order of its fields. A candle that has a
 * value missing or that is not a number is left out, as a provider that has none for the hour gives
 * a null.
 */
export function candleOf(
  opened: Json | undefined,
  open: Json | undefined,
  high: Json | undefined,
  low: Json | undefined,
  close: Json | undefined,
  volume: Json | undefined,
): JsonOut {
  const at = num(opened);
  const prices = [open, high, low, close].map(num);
  if (at === undefined || prices.some((price) => price === undefined))
    return undefined;
  const [o, h, l, c] = prices;
  return {
    time: new Date(at).toISOString(),
    open: o,
    high: h,
    low: l,
    close: c,
    volume: num(volume),
  };
}

/** The candles that were made: a row the provider gave with no time or no price is not one. */
export function made(candles: readonly JsonOut[]) {
  return candles.filter((one) => one !== undefined);
}

/**
 * An amount as a decimal string, from what a provider gives: a number that is already in whole
 * tokens, a decimal string, or the smallest units as text with the `decimals` that make them whole.
 * Never an exponent, which a decimal string does not have.
 */
export function amountOf(
  value: Json | undefined,
  decimals?: Json,
): string | undefined {
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) return value;
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const fixed = value.toFixed(
    typeof decimals === "number" ? Math.min(decimals, 20) : 18,
  );
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

/** An amount in the smallest units of a token, as text, in whole tokens: `1500` of 3 decimals is `1.5`. */
export function wholeTokens(
  raw: Json | undefined,
  decimals: Json | undefined,
): string | undefined {
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return undefined;
  if (
    typeof decimals !== "number" ||
    !Number.isInteger(decimals) ||
    decimals < 0
  )
    return undefined;
  const digits = raw.replace(/^0+(?=\d)/, "").padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  const fraction = digits.slice(cut).replace(/0+$/, "");
  return fraction === ""
    ? digits.slice(0, cut)
    : `${digits.slice(0, cut)}.${fraction}`;
}

/** The items of a list, or none where it is not one. */
export function listOf(value: Json | undefined): readonly Json[] {
  return Array.isArray(value) ? value : [];
}

/**
 * The tokens a capability lists, from the holdings of a wallet as a provider lists them. A holding
 * that has no address or no amount is left out, since what the capability gives always has both.
 */
export function holdings(
  items: readonly Json[],
  read: (item: Json) => {
    readonly token: Json | undefined;
    readonly symbol: Json | undefined;
    readonly amount: string | undefined;
    readonly usd_value: number | undefined;
  },
): JsonOut {
  return items.flatMap((item) => {
    const one = read(item);
    return typeof one.token === "string" && one.amount !== undefined
      ? [one]
      : [];
  });
}

/** A time as ISO 8601 UTC, from what a provider gives for it; nothing for what is not a time. */
export function isoOf(value: Json | undefined): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  // Milliseconds since the epoch, as a number or as text, which `Date` does not read as text.
  const time = new Date(
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
  );
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

/**
 * The entries of a list that a provider gives, each as a capability tells it: only those that
 * have what the capability always gives. All of them, as many as the provider gave, as `pagesOf` does.
 */
export function entries(
  list: Json | undefined,
  read: (item: Json) => Readonly<Record<string, JsonOut>>,
  /** What an entry needs to be one, as the capability says it always has. */
  required: readonly string[] = ["url"],
  /** For a list that is part of an answer and not its rows, such as the top of a breakdown: how many it keeps. */
  most?: number,
): JsonOut {
  if (!Array.isArray(list)) return undefined;
  const found = list
    .map(read)
    .filter((one) =>
      required.every((key) => typeof one[key] === "string" && one[key] !== ""),
    );
  return most === undefined ? found : found.slice(0, most);
}

/** A text, or nothing where a provider gives something else or an empty one. */
export function textOf(value: Json | undefined): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** A whole number, from a provider that gives it as a number or as a decimal; nothing for anything else. */
export function wholeOf(value: Json | undefined): number | undefined {
  const parsed = num(value);
  return parsed === undefined ? undefined : Math.round(parsed);
}

/** The names of the people in a list, where a provider gives each as an object with a `name` at `path`. */
export function namesOf(
  list: Json | undefined,
  ...path: (string | number)[]
): string[] {
  return listOf(list).flatMap((one) => {
    const name = textOf(at(one, ...path));
    return name === undefined ? [] : [name];
  });
}

/** A page of a website as a list of them gives it: an address alone, or an object with it and a title. */
export function pageOf(item: Json): Readonly<Record<string, JsonOut>> {
  return typeof item === "string"
    ? { url: textOf(item) }
    : { url: textOf(at(item, "url")), title: textOf(at(item, "title")) };
}

/** The host of an address, or nothing for what is not an address that has one. */
export function hostOf(address: string): string | undefined {
  try {
    const { hostname } = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`,
    );
    return hostname === "" ? undefined : hostname;
  } catch {
    return undefined;
  }
}

/**
 * The coins a capability ranks, from the list a provider gives, each with the fields it names
 * them under. A coin with no symbol or no name is left out, since what the capability gives
 * always has both.
 */
export function coinsOf(
  list: Json | undefined,
  names: {
    readonly rank: string;
    readonly price: string;
    readonly cap: string;
    readonly volume: string;
    readonly change: string;
  },
): JsonOut {
  return listOf(list).flatMap((one) => {
    const symbol = textOf(at(one, "symbol"))?.toUpperCase();
    const name = textOf(at(one, "name"));
    return symbol === undefined || name === undefined
      ? []
      : [
          {
            rank: wholeOf(at(one, names.rank)),
            symbol,
            name,
            price_usd: num(at(one, names.price)),
            market_cap_usd: num(at(one, names.cap)),
            volume_24h_usd: num(at(one, names.volume)),
            change_24h_pct: num(at(one, names.change)),
          },
        ];
  });
}

/** Where a provider says there is a page after this one, besides the token that asks for it. */
export interface TokenPaging {
  /** Where the answer holds the token, `[param]` unless it says. */
  readonly token?: readonly (string | number)[];
  /** A flag in the answer that is true while there is more: the last page may still hold a token. */
  readonly more?: readonly (string | number)[];
  /** A flag in the answer that is true on the last page. */
  readonly last?: readonly (string | number)[];
  /** The list of the answer, which must hold items for a page to follow. */
  readonly items?: readonly (string | number)[];
  /** The parameter takes a number, though the answer may give the token as text. */
  readonly number?: boolean;
}

/** Whether a flag in an answer is set, as a provider writes it: true, `1` or the text `true`. */
export const isSet = (flag: Json | undefined): boolean =>
  flag === true || flag === 1 || flag === "true" || flag === "1";

/**
 * A provider that pages by a token its answer gives: the next page is asked with it, in the query
 * parameter `param`, and an answer with none, or one that says it is the last, ends the list.
 */
export function tokenPaging(
  param: string,
  options: TokenPaging = {},
): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      if (
        options.more !== undefined &&
        !isSet(at(response.body, ...options.more))
      )
        return null;
      if (
        options.last !== undefined &&
        isSet(at(response.body, ...options.last))
      )
        return null;
      const token = at(response.body, ...(options.token ?? [param]));
      if (
        (typeof token !== "string" || token === "") &&
        typeof token !== "number"
      )
        return null;
      return {
        query: {
          ...input.query,
          [param]: options.number === true ? Number(token) : String(token),
        },
      };
    },
  };
}

/**
 * A provider that pages by page number, from 1: the next page is the number after this one, for as
 * long as the answer says there is more, has pages left, or still holds items.
 */
export function numberedPages(
  param: string,
  options: {
    /** A flag in the answer that is true while there is more. */
    readonly more?: readonly (string | number)[];
    /** How many pages the answer says there are. */
    readonly pages?: readonly (string | number)[];
    /** The list of the answer: the page after one that holds items, when nothing else says. */
    readonly items?: readonly (string | number)[];
    /** The parameter takes the number as text. */
    readonly text?: boolean;
    /** The number of the first page, which is the one asked for when none was: 1 unless this says. */
    readonly first?: number;
  },
): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const page = pageNumberOf(input, param, options.first);
      const pages = options.pages && at(response.body, ...options.pages);
      const has =
        options.more !== undefined
          ? isSet(at(response.body, ...options.more))
          : typeof pages === "number" || typeof pages === "string"
            ? page < Number(pages)
            : options.items !== undefined &&
              filled(at(response.body, ...options.items));
      if (!has) return null;
      return {
        query: {
          ...input.query,
          [param]: options.text === true ? String(page + 1) : page + 1,
        },
      };
    },
  };
}

/** The page asked for, the first when none was. */
export function pageNumberOf(input: Input, param: string, first = 1): number {
  const page = Number(input.query[param]);
  return Number.isInteger(page) && page >= first ? page : first;
}

/**
 * The operations of a provider with the pagination of those a table names, by the operation's name:
 * for a provider whose operations are written from its OpenAPI document, which has no place for how
 * its pages follow.
 */
export function paged(
  table: Readonly<Record<string, PaginationDefinition>>,
): <Operation extends OperationDefinition>(operation: Operation) => Operation {
  return (operation) => {
    const pagination = table[operation.name];
    return pagination === undefined ? operation : { ...operation, pagination };
  };
}
