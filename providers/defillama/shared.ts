import type {
  Json,
  NoResultRule,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";

/** A request as `generate.ts` writes it: what DefiLlama's document says of it. */
export interface Written {
  readonly name: string;
  readonly group: string;
  readonly path: string;
  readonly base: string;
  readonly summary: string;
  readonly description: string;
  readonly params: readonly {
    readonly name: string;
    readonly in: "path" | "query";
    readonly type: "string" | "integer" | "number" | "boolean";
    readonly required: boolean;
    readonly describes?: string;
    readonly example?: string;
  }[];
  readonly example: Readonly<Record<string, string | number | boolean>>;
}

/** What DefiLlama answers for a protocol, a chain or a slug that it does not know. */
const notFound: NoResultRule = {
  when: ({ response }) =>
    response.status === 400 &&
    typeof response.body === "string" &&
    /not found/i.test(response.body),
};

// The overview requests answer with every protocol's whole history unless the charts are left out,
// which is over the 8 MiB that duang returns, so they are left out unless the input says not.
const LEAN = ["excludeTotalDataChart", "excludeTotalDataChartBreakdown"];
const LEAN_NOTE =
  "`excludeTotalDataChart=true` and `excludeTotalDataChartBreakdown=true` leave out the charts, which are most of a large answer.";

const DATA_TYPES = [
  "`dataType` is metric-specific. fees: dailyFees (default), dailyRevenue, dailySupplySideRevenue, dailyHoldersRevenue, dailyProtocolRevenue. dexs and derivatives: dailyVolume, dailyNotionalVolume.",
  "options: dailyNotionalVolume, dailyPremiumVolume. open-interest: openInterestAtEnd, shortOpenInterestAtEnd, longOpenInterestAtEnd. liquidations: dailyLiquidationsVolume, dailyCollateralLiquidated. bridges: dailyAggregatedVolume, dailyOutgoingVolume, dailyIncomingVolume, dailyTxCount.",
];
const LARGE =
  "The answer can be several MB; one that is over the 8 MiB that duang returns fails as a rejected call.";

const schemaOf = (param: Written["params"][number]) => ({
  type: param.type,
  ...(param.type === "string" ? { minLength: 1, maxLength: 2000 } : {}),
  ...(param.describes === undefined
    ? {}
    : { description: param.describes.slice(0, 400) }),
});

export function operationOf(
  written: Written,
  pro: boolean,
): OperationDefinition {
  const where = (place: "path" | "query") =>
    written.params.filter((param) => param.in === place);
  const path = where("path");
  const query = where("query");
  const lean = query.some((param) => LEAN.includes(param.name));
  const notes = [
    ...(written.params.some((param) => param.name === "dataType")
      ? DATA_TYPES
      : []),
    ...(/^(overview|summary)-/.test(written.name) ||
    written.name === "stablecoinprices" ||
    written.name === "stablecoin" ||
    written.name === "protocol"
      ? [LARGE]
      : []),
    ...(lean ? [LEAN_NOTE] : []),
  ];
  const exampleOf = (params: Written["params"]): Record<string, Json> =>
    Object.fromEntries(
      params.flatMap((param): [string, Json][] => {
        const given = written.example[param.name];
        if (given !== undefined) return [[param.name, given]];
        return LEAN.includes(param.name) ? [[param.name, true]] : [];
      }),
    );
  const pathExample = exampleOf(path);
  const queryExample = exampleOf(query);
  return {
    name: written.name,
    meta: {
      summary: written.summary,
      description: written.description,
      group: written.group,
      ...(notes.length === 0 ? {} : { notes }),
    },
    examples: [
      {
        input: {
          ...(path.length === 0 ? {} : { path: pathExample }),
          ...(Object.keys(queryExample).length === 0
            ? {}
            : { query: queryExample }),
        },
      },
    ],
    effect: "read",
    // The free API needs no key; the Pro API's key goes before the path (see provider.ts).
    ...(pro ? {} : { anonymous: true }),
    ...(written.params.length === 0
      ? {}
      : {
          input: parameters({
            ...(path.length === 0
              ? {}
              : {
                  path: Object.fromEntries(
                    path.map((one) => [one.name, schemaOf(one)]),
                  ),
                }),
            ...(query.length === 0
              ? {}
              : {
                  query: Object.fromEntries(
                    query.map((one) => [one.name, schemaOf(one)]),
                  ),
                }),
            required: query
              .filter((one) => one.required)
              .map((one) => one.name),
          }),
        }),
    noResult: notFound,
    request: { baseUrl: written.base, method: "GET", path: written.path },
  };
}
