import {
  at,
  type FailureRule,
  type Injection,
  type InputSchema,
  type Json,
  type NoResultRule,
  type OperationDefinition,
} from "@duang-ai/engine/definition";
import { type Place, placed, placedInput } from "../input";

/** Where OKX's global site serves its API. */
export const OKX = "https://www.okx.com";

export type { Place } from "../input";

/**
 * An operation as `generate.ts` writes it. `none` needs nothing, and `signed` is a request that is
 * signed with the API key's secret, as OKX asks of every private request.
 */
export interface Written {
  readonly name: string;
  readonly group: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly effect: "read" | "write";
  readonly summary: string;
  readonly description: string;
  readonly notes?: readonly string[];
  readonly input: InputSchema;
  readonly place: Place;
  readonly examples: readonly {
    readonly input: Readonly<Record<string, Json>>;
  }[];
  readonly security: "none" | "signed";
}

// OKX's authentication (okx.com/docs-v5/en/#overview-rest-authentication): four headers. The
// signature is a base64 HMAC-SHA256, made with the secret, of the time as an ISO 8601 string with
// milliseconds, the method, the path with its query and the body as sent.
const SIGNED: readonly Injection[] = [
  { in: "header", name: "OK-ACCESS-KEY", value: "{key}" },
  { in: "header", name: "OK-ACCESS-PASSPHRASE", value: "{passphrase}" },
  { in: "header", name: "OK-ACCESS-TIMESTAMP", value: "{now_iso}" },
  {
    in: "header",
    name: "OK-ACCESS-SIGN",
    sign: {
      hmac: "sha256",
      secret: "secret",
      over: "{now_iso}{method}{path_query}{body}",
      encoding: "base64",
    },
  },
];

/**
 * OKX answers a failure with a `code` other than "0" and a `msg` saying why, mostly with a 200.
 * 51001 is an instrument it does not have, which is the miss. What is wrong with the key, the
 * passphrase, the signature, the address it is called from or what the key may do is the
 * credential; 50102 is a time that is off, and the rest of 50xxx a service that is not there.
 */
const REFUSED = new Set([
  "50100",
  "50101",
  "50105",
  "50110",
  "50111",
  "50113",
  "50114",
  "50119",
  "50120",
]);
export const failure: FailureRule = ({ response }) => {
  const code = at(response.body, "code");
  if (typeof code !== "string" || code === "0" || code === "51001")
    return undefined;
  if (code === "50011" || code === "50061") return "rate_limited";
  if (REFUSED.has(code)) return "credential_refused";
  if (
    code === "50001" ||
    code === "50013" ||
    code === "50026" ||
    code === "50102"
  )
    return "provider_unavailable";
  return "provider_rejected";
};

export const noData: NoResultRule = {
  when: ({ response }) => {
    const code = at(response.body, "code");
    const data = at(response.body, "data");
    return (
      code === "51001" ||
      (response.status === 200 &&
        code === "0" &&
        Array.isArray(data) &&
        data.length === 0)
    );
  },
};

export function operationOf(written: Written): OperationDefinition {
  const { place } = written;
  return {
    name: written.name,
    meta: {
      summary: written.summary,
      description: written.description,
      group: written.group,
      ...(written.notes === undefined ? {} : { notes: [...written.notes] }),
    },
    effect: written.effect,
    examples: written.examples.map((example) => ({
      input: placedInput(example.input, place),
    })),
    input: placed(written.input, place),
    ...(written.security === "none"
      ? { anonymous: true }
      : { auth: { inject: [...SIGNED] } }),
    failure,
    ...(written.effect === "read" ? { noResult: noData } : {}),
    request: {
      baseUrl: OKX,
      method: written.method,
      path: written.path,
    },
  };
}
