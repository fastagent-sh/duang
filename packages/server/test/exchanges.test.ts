import { prepareRequest } from "@duang-ai/engine/request";
import { binance } from "@duang-ai/providers/binance";
import { okx } from "@duang-ai/providers/okx";
import { polymarket } from "@duang-ai/providers/polymarket";
import { expect, test } from "vitest";
import { redactSecret } from "../src/credentials/inject";
import type { ProviderDirectory } from "../src/providers/directory";
import { catalog, operationOf, shipping } from "./support/provider";
import { MemorySecrets, vaultWith } from "./support/vault";

// What the operations of Binance, OKX and Polymarket are made to do, and what they cannot be made
// to do. These sign each request with the team's secret, and one of them moves assets. Nothing
// here is sent to an exchange: a request goes to a double.

shipping(binance, okx, polymarket);
const directory: ProviderDirectory = {
  async find(_team, name) {
    const provider = catalog.providers.find((one) => one.name === name);
    return provider === undefined ? undefined : { provider, source: "catalog" };
  },
  async list() {
    return catalog.providers.map((provider) => ({
      provider,
      source: "catalog" as const,
    }));
  },
};

function providerOf(name: string) {
  const provider = catalog.providers.find((one) => one.name === name);
  if (provider === undefined) throw new Error(`No ${name} in the catalog`);
  return provider;
}

/** The vault with a team's secret for an exchange, and the requests it sent to a double. */
async function exchange(
  name: string,
  secret: Record<string, string>,
  time: number,
) {
  const received: Request[] = [];
  const service = await vaultWith(
    new MemorySecrets(),
    async (outgoing) => {
      received.push(outgoing);
      return Response.json({ ok: true });
    },
    undefined,
    directory,
    { now: () => time },
  );
  const stored = await service.store({
    teamId: "team-a",
    provider: name,
    secret: redactSecret(secret),
  });
  if (stored.kind !== "stored") throw new Error("Not stored");
  return { service, received, secretRef: stored.secretRef };
}

function prepared(
  name: string,
  operation: string,
  input: Record<string, unknown>,
) {
  const made = prepareRequest(
    catalog,
    operationOf(`${name}/${operation}`).key,
    input,
  );
  if (made.kind !== "prepared") throw new Error(JSON.stringify(made));
  return made.request;
}

/** The requests of operations, sent in turn with a team's secret, as the double received them. */
async function sendAll(
  name: string,
  secret: Record<string, string>,
  time: number,
  operations: readonly (readonly [string, Record<string, unknown>])[],
) {
  const { service, received, secretRef } = await exchange(name, secret, time);
  for (const [operation, input] of operations)
    await service.send({
      teamId: "team-a",
      secretRef,
      request: prepared(name, operation, input),
    });
  return received;
}

// ---- Binance

// The example of a signed request in Binance's own documentation:
// https://developers.binance.com/docs/binance-spot-api-docs/rest-api/request-security
const DOCUMENTED = {
  key: "vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A",
  secret: "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j",
  time: 1499827319559,
  query:
    "symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559",
  signature: "c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71",
};

const binanceSecret = { key: DOCUMENTED.key, secret: DOCUMENTED.secret };

test("binance: a new order goes out as Binance documents it, with its signature", async () => {
  const { service, received, secretRef } = await exchange(
    "binance",
    binanceSecret,
    DOCUMENTED.time,
  );
  const request = prepared("binance", "new-order", {
    query: {
      symbol: "LTCBTC",
      side: "BUY",
      type: "LIMIT",
      timeInForce: "GTC",
      quantity: 1,
      price: 0.1,
      recvWindow: 5000,
    },
  });
  await service.send({ teamId: "team-a", secretRef, request });
  const [outgoing] = received;
  expect(outgoing?.method).toBe("POST");
  expect(outgoing?.url).toBe(
    `https://api.binance.com/api/v3/order?${DOCUMENTED.query}&signature=${DOCUMENTED.signature}`,
  );
  expect(outgoing?.headers.get("x-mbx-apikey")).toBe(DOCUMENTED.key);
});

test("binance: nothing is offered that takes assets out of an account or to another", () => {
  const reaching = providerOf("binance").operations.filter(
    (operation) =>
      operation.request.method !== "GET" &&
      /withdraw|transfer|giftcard|ipRestriction|FastWithdraw|userDataStream|listen-key/i.test(
        operation.request.path,
      ),
  );
  expect(reaching.map((operation) => operation.id)).toEqual([]);
});

// ---- OKX

// The time and secret of the example in OKX's documentation
// (okx.com/docs-v5/en/#overview-rest-authentication). The signatures were made apart with Python's
// hmac and base64 over the pre-hash string it describes: time + method + path with its query +
// body.
const OKX = {
  key: "a-key",
  secret: "22582BD0CFF14C41EDBF1AB98506286D",
  passphrase: "a-passphrase",
  time: Date.parse("2020-12-08T09:08:57.715Z"),
};

const okxSecret = {
  key: OKX.key,
  secret: OKX.secret,
  passphrase: OKX.passphrase,
};

test("okx: an order is signed over the body as it is sent", async () => {
  const [outgoing] = await sendAll("okx", okxSecret, OKX.time, [
    [
      "trade-place-order",
      {
        body: {
          instId: "BTC-USDT",
          tdMode: "cash",
          side: "buy",
          ordType: "limit",
          sz: "1",
          px: "1",
        },
      },
    ],
  ]);
  expect(outgoing?.method).toBe("POST");
  expect(await outgoing?.text()).toBe(
    '{"instId":"BTC-USDT","tdMode":"cash","side":"buy","ordType":"limit","sz":"1","px":"1"}',
  );
  expect(outgoing?.headers.get("ok-access-sign")).toBe(
    "OAPZjNYZuTBGURw0JbB1UFbLfbdzqm+nN2jNPktNsOM=",
  );
});

test("okx: a list is the whole body of an operation that takes one", async () => {
  const [outgoing] = await sendAll("okx", okxSecret, OKX.time, [
    [
      "trade-cancel-batch-orders",
      { body: [{ instId: "BTC-USDT", ordId: "1" }] },
    ],
  ]);
  expect(await outgoing?.text()).toBe('[{"instId":"BTC-USDT","ordId":"1"}]');
  expect(outgoing?.headers.get("ok-access-sign")).toBe(
    "NbFn1wAq8GhEauMgAQdic9OHxj0WJlV46OBtV8rAjrU=",
  );
});

test("okx: nothing is offered that takes assets out of an account or to another, or changes a sub-account's keys", () => {
  const paths = providerOf("okx").operations.map(
    (one) => `${one.request.method} ${one.request.path}`,
  );
  expect(
    paths.filter(
      (path) =>
        /^(POST|DELETE) /.test(path) &&
        /withdraw|transfer|move-positions|subaccount\/(apikey|delete-apikey|modify-apikey|create-subaccount)/.test(
          path,
        ),
    ),
  ).toEqual([]);
  expect(paths).not.toContain("POST /api/v5/asset/withdrawal");
});

// ---- Polymarket

// Signatures made apart, with Python's hmac and urlsafe_b64encode over what Polymarket documents
// (docs.polymarket.com/api-reference/authentication): the secret decoded from base64, signing the
// time in seconds, the method, the path without its query and the body as sent.
const POLYMARKET = {
  key: "7b1e2d60-6f9a-4dd7-8f3e-21b8f94c77a2",
  secret: "c2VjcmV0LWtleS1mb3ItdGVzdGluZz8-Pw==",
  passphrase: "a-passphrase",
  address: "0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826",
  time: 1700000000000,
};

const polymarketSecret = {
  key: POLYMARKET.key,
  secret: POLYMARKET.secret,
  passphrase: POLYMARKET.passphrase,
  address: POLYMARKET.address,
};

test("polymarket: a request with a body is signed over the body as it is sent", async () => {
  const [outgoing] = await sendAll(
    "polymarket",
    polymarketSecret,
    POLYMARKET.time,
    [["cancel-order", { body: { orderID: "0xabc" } }]],
  );
  expect(outgoing?.method).toBe("DELETE");
  expect(await outgoing?.text()).toBe('{"orderID":"0xabc"}');
  expect(outgoing?.headers.get("poly_signature")).toBe(
    "SvPdE-VIgl6Er4-fdCWqT_HcNkcIHBs81Vchzl0Wc1Q=",
  );
});

test("polymarket: nothing is offered that needs the wallet's signature or makes or deletes credentials", () => {
  const provider = providerOf("polymarket");
  const paths = provider.operations.map(
    (one) => `${one.request.method} ${one.request.path}`,
  );
  expect(paths).not.toContain("POST /order");
  expect(paths).not.toContain("POST /orders");
  expect(paths.filter((path) => /\/auth\//.test(path))).toEqual([
    "GET /auth/ban-status/closed-only",
    "GET /auth/builder-api-key",
  ]);
  expect(provider.hosts.filter((host) => /relayer|bridge/.test(host))).toEqual(
    [],
  );
});
