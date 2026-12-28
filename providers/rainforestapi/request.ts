import {
  type Answered,
  at,
  type CapabilityMapping,
  type CostDefinition,
  Declined,
  decline,
  type Fields,
  filled,
  type Input,
  type Json,
  type JsonOut,
  type NoResultRule,
  type OperationDefinition,
  type PaginationDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";

export const TEXT = { type: "string", minLength: 1 } as const;
export const URL_TEXT = { type: "string", format: "uri" } as const;
export const POSITIVE_INT = { type: "integer", minimum: 1 } as const;
export const BOOL = { type: "boolean" } as const;

export const AMAZON_DOMAINS: Readonly<Record<string, string>> = {
  US: "amazon.com",
  GB: "amazon.co.uk",
  UK: "amazon.co.uk",
  DE: "amazon.de",
  FR: "amazon.fr",
  IT: "amazon.it",
  ES: "amazon.es",
  JP: "amazon.co.jp",
  CA: "amazon.ca",
  AU: "amazon.com.au",
  IN: "amazon.in",
  MX: "amazon.com.mx",
  BR: "amazon.com.br",
  NL: "amazon.nl",
  SE: "amazon.se",
  PL: "amazon.pl",
  BE: "amazon.com.be",
  SG: "amazon.sg",
  AE: "amazon.ae",
  SA: "amazon.sa",
  EG: "amazon.eg",
  TR: "amazon.com.tr",
  ZA: "amazon.co.za",
};

export function amazonDomainOf(country: Json | undefined): string | Declined {
  const code =
    typeof country === "string" && country.trim() !== ""
      ? country.trim().toUpperCase()
      : "US";
  const domain = AMAZON_DOMAINS[code];
  if (domain === undefined) {
    return decline(`does not cover Amazon marketplace ${code}`, "country");
  }
  return domain;
}

/** Exact credits reported in `request_info.credits_used_this_request`, when present. */
export const reportedCredits = ({ response }: Answered): number | null => {
  const used = at(response.body, "request_info", "credits_used_this_request");
  return typeof used === "number" && Number.isFinite(used) ? used : null;
};

/** Strips account credit balances and quota fields from `request_info` before answering callers. */
export const COST: CostDefinition = {
  amount: reportedCredits,
  unit: "credits",
  fields: [
    "request_info.credits_used",
    "request_info.credits_used_this_request",
    "request_info.credits_remaining",
    "request_info.credits_reset_at",
    "request_info.credits_limit",
    "request_info.credits_required",
    "request_info.overage_used",
    "request_info.overage_limit",
    "request_info.overage_remaining",
    "request_info.topup_credits_remaining",
  ],
};

/** Max credits billed for a single- or multi-page request bounded by `max_page`. */
export const pageBound = (input: Input): number => {
  const maxPage = input.query.max_page;
  return typeof maxPage === "number" && Number.isFinite(maxPage) && maxPage >= 1
    ? Math.floor(maxPage)
    : 1;
};

export function creditsUsage(
  estimate: (input: Input) => number | null,
): UsageDefinition {
  return {
    meters: {
      credits: {
        estimate,
        count: (answered) => {
          const { response, input } = answered;
          if (
            response.status < 200 ||
            response.status >= 300 ||
            at(response.body, "request_info", "success") === false
          ) {
            return 0;
          }
          const said = reportedCredits(answered);
          if (said !== null) return said;
          return estimate(input);
        },
      },
    },
  };
}

/** Localization parameters accepted across Rainforest API `/request` operations. */
export const LOCALE_PARAMS = {
  language: TEXT,
  currency: TEXT,
} as const;

export const LOCATION_PARAMS = {
  ...LOCALE_PARAMS,
  customer_location: TEXT,
  customer_zipcode: TEXT,
} as const;

export const PAGE_PARAMS = {
  page: POSITIVE_INT,
  max_page: POSITIVE_INT,
} as const;

const hasNextPage = ({ response }: Answered): boolean => {
  const pagination = at(response.body, "pagination");
  if (at(pagination, "has_next_page") === false) return false;
  const current = at(pagination, "current_page");
  const total = at(pagination, "total_pages");
  if (typeof current === "number" && typeof total === "number") {
    return current < total;
  }
  return (
    at(pagination, "has_next_page") === true ||
    filled(at(pagination, "next_page_link"))
  );
};

const PAGE_PAGINATION: PaginationDefinition = {
  next: (answered) => {
    const { type: _, ...rest } = answered.input.query;
    if (typeof rest.max_page === "number" || !hasNextPage(answered)) {
      return null;
    }
    const current = typeof rest.page === "number" ? rest.page : 1;
    return { query: { ...rest, page: current + 1 } };
  },
};

export interface RequestSpec {
  readonly name: string;
  /** Rainforest API `type=` query parameter value (e.g. `product`, `search`, `offers`). */
  readonly type: string;
  readonly summary: string;
  readonly description: string;
  readonly notes?: readonly string[];
  readonly examples: readonly { readonly input: Fields }[];
  readonly properties: Readonly<Record<string, Json>>;
  readonly required?: readonly string[];
  readonly paginated?: boolean;
  /** Whether `customer_location` / `customer_zipcode` are accepted (excluded for `deals`). */
  readonly location?: boolean;
  readonly estimate?: (input: Input) => number | null;
  readonly noResult?: NoResultRule;
  readonly output?: Exclude<
    Json,
    null | string | number | boolean | readonly Json[]
  >;
  readonly capability?: {
    readonly name: string;
    readonly input: (
      asked: Fields,
    ) => Readonly<Record<string, JsonOut>> | Declined;
    readonly output: CapabilityMapping["output"];
  };
}

export function rainforestOperation(spec: RequestSpec): OperationDefinition {
  const { capability, paginated = false, location = true } = spec;
  const estimate = spec.estimate ?? (paginated ? pageBound : () => 1);
  const queryProperties: Record<string, Json> = {
    ...spec.properties,
    ...(paginated ? PAGE_PARAMS : {}),
    ...(location ? LOCATION_PARAMS : LOCALE_PARAMS),
  };

  return {
    name: spec.name,
    meta: {
      summary: spec.summary,
      description: spec.description,
      ...(spec.notes === undefined ? {} : { notes: spec.notes }),
    },
    examples: spec.examples.map((example) => ({
      input: { query: example.input },
    })),
    effect: "read",
    usage: creditsUsage(estimate),
    cost: COST,
    ...(capability === undefined
      ? {}
      : {
          capability: {
            name: capability.name,
            input: (asked) => {
              const mapped = capability.input(asked);
              return mapped instanceof Declined ? mapped : { query: mapped };
            },
            output: capability.output,
          },
        }),
    ...(spec.noResult === undefined ? {} : { noResult: spec.noResult }),
    ...(paginated ? { pagination: PAGE_PAGINATION } : {}),
    ...(spec.output === undefined ? {} : { output: spec.output }),
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: queryProperties,
          ...(spec.required === undefined
            ? {}
            : { required: [...spec.required] }),
        },
      },
      ...(spec.required === undefined ? {} : { required: ["query"] }),
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/request",
      query: { type: spec.type },
    },
  };
}
