import type { Injection } from "@duang-ai/engine/definition";
import type { PreparedRequest } from "@duang-ai/engine/request";
import { describe, expect, test } from "vitest";
import { inject as injected, redactSecret } from "./inject";

// 2017-07-12T02:41:59.559Z, the moment of Binance's documented example.
const NOW = 1499827319559;
const inject = (
  request: PreparedRequest,
  injections: readonly Injection[],
  secret: Record<string, string>,
  allowedHosts?: readonly string[],
) => injected(request, injections, redactSecret(secret), NOW, allowedHosts);

const request: PreparedRequest = {
  provider: "p",
  operation: "p/o",
  method: "GET",
  url: "https://api.p.test/v1/o?a=b%20c&api_key=old&API+KEY=x&z=1",
  headers: { accept: "application/json", "x-api-key": "caller" },
};
const bearer: Injection = {
  in: "header",
  name: "Authorization",
  value: "Bearer {key}",
};
const message = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected an error");
};

describe("injecting a secret into a request", () => {
  test("a header replaces the caller's own, whatever its case, and leaves the request untouched", async () => {
    const secret = { key: "sk-secret" };
    const out = await inject(
      {
        ...request,
        headers: { ...request.headers, AUTHORIZATION: "Bearer caller" },
      },
      [bearer, { in: "header", name: "X-API-Key", value: "{key}" }],
      secret,
    );
    expect(out.headers).toEqual({
      accept: "application/json",
      authorization: "Bearer sk-secret",
      "x-api-key": "sk-secret",
    });
    expect(request.headers).toEqual({
      accept: "application/json",
      "x-api-key": "caller",
    });
    expect(out.url).toBe(request.url);
  });

  test("a secret that could break out of a header is refused, and no error shows it", async () => {
    for (const key of ["sk\r\nX-Evil: 1", "sk\nx", "sk\u0000", "sk\u2603"]) {
      const shown = await message(() => inject(request, [bearer], { key }));
      expect(shown).not.toContain("sk");
    }
    const missing = await message(() =>
      inject(request, [bearer], { other: "sk-secret" }),
    );
    expect(missing).toContain("key");
    expect(missing).not.toContain("sk-secret");
    await expect(
      inject(request, [{ in: "header", name: "Host", value: "x" }], {}),
    ).rejects.toThrow();
  });

  test("a query parameter replaces every one of that name, however it was written, and keeps the rest", async () => {
    const out = await inject(
      request,
      [{ in: "query", name: "api_key", value: "{key}" }],
      { key: "a b&c=d/é" },
    );
    expect(out.url).toBe(
      "https://api.p.test/v1/o?a=b%20c&API+KEY=x&z=1&api_key=a%20b%26c%3Dd%2F%C3%A9",
    );
    const spaced = await inject(
      request,
      [{ in: "query", name: "API KEY", value: "{key}" }],
      { key: "k" },
    );
    expect(new URL(spaced.url).search).toBe(
      "?a=b%20c&api_key=old&z=1&API%20KEY=k",
    );
    expect(
      (
        await inject(
          { ...request, url: "https://api.p.test/v1/o" },
          [{ in: "query", name: "k", value: "v" }],
          {},
        )
      ).url,
    ).toBe("https://api.p.test/v1/o?k=v");
  });

  test("a secret is put before the path as one segment, and cannot reach another", async () => {
    const out = await inject(
      { ...request, url: "https://pro.p.test/api/overview?x=1" },
      [{ in: "path", value: "/{key}" }],
      { key: "abc123" },
    );
    expect(out.url).toBe("https://pro.p.test/abc123/api/overview?x=1");
    for (const key of ["..", "a/b", "a%2Fb", "a b", "é"]) {
      const result = await inject(
        { ...request, url: "https://pro.p.test/api" },
        [{ in: "path", value: "/{key}" }],
        { key },
      ).then(
        (sent) => new URL(sent.url).pathname,
        () => "refused",
      );
      // Either it is refused, or it is one segment in front of the path.
      expect(result === "refused" || result.endsWith("/api")).toBe(true);
      expect(result.split("/").filter((part) => part === "..")).toEqual([]);
    }
    expect(
      await message(() =>
        inject(
          { ...request, url: "https://pro.p.test/api" },
          [{ in: "path", value: "/{key}" }],
          { key: ".." },
        ),
      ),
    ).not.toContain("..");
  });

  test("a tenant subdomain is prepended as a DNS label and rejects host-escape characters", async () => {
    const out = await inject(
      {
        ...request,
        url: "https://myshopify.com/admin/api/2025-01/orders.json?limit=10",
      },
      [
        { in: "host", value: "{shop}" },
        { in: "header", name: "X-Shopify-Access-Token", value: "{token}" },
      ],
      { shop: "My-Store-01", token: "shpat_secret" },
    );
    expect(out.url).toBe(
      "https://my-store-01.myshopify.com/admin/api/2025-01/orders.json?limit=10",
    );
    expect(out.headers["x-shopify-access-token"]).toBe("shpat_secret");

    for (const bad of [
      "",
      "a.b",
      "evil.com#",
      "evil.com/",
      "evil.com?",
      "evil.com@",
      "evil:8443",
      "-leading",
      "trailing-",
      "has space",
      "a".repeat(64),
    ]) {
      const error = await message(() =>
        inject(
          { ...request, url: "https://myshopify.com/admin/api/orders.json" },
          [{ in: "host", value: "{shop}" }],
          { shop: bad },
        ),
      );
      expect(error).toContain("cannot go in the host");
      if (bad !== "") expect(error).not.toContain(bad);
    }

    expect(
      await message(() =>
        inject(
          { ...request, url: "http://myshopify.com/admin/api/orders.json" },
          [{ in: "host", value: "{shop}" }],
          { shop: "acme" },
        ),
      ),
    ).toContain("cannot go in the host");
  });

  test("replace-mode host injection switches to a registered provider host and refuses unregistered or malformed hosts", async () => {
    const allowed = [
      "https://api.datadoghq.com",
      "https://api.datadoghq.eu",
      "https://api.us3.datadoghq.com",
    ];
    const out = await inject(
      {
        ...request,
        url: "https://api.datadoghq.com/api/v1/monitor?page=2",
      },
      [
        { in: "host", value: "{site}", mode: "replace" },
        { in: "header", name: "DD-API-KEY", value: "{apiKey}" },
      ],
      { site: "api.datadoghq.eu", apiKey: "dd_secret" },
      allowed,
    );
    expect(out.url).toBe("https://api.datadoghq.eu/api/v1/monitor?page=2");
    expect(out.headers["dd-api-key"]).toBe("dd_secret");

    expect(
      await message(() =>
        inject(
          { ...request, url: "https://api.datadoghq.com/api/v1/monitor" },
          [{ in: "host", value: "{site}", mode: "replace" }],
          { site: "evil.example" },
          allowed,
        ),
      ),
    ).toContain("not registered for this provider");

    expect(
      await message(() =>
        inject(
          { ...request, url: "https://api.datadoghq.com/api/v1/monitor" },
          [{ in: "host", value: "{site}", mode: "replace" }],
          { site: "api.datadoghq.eu" },
          ["https://api.datadoghq.com", "https://api.datadoghq.eu/v2"],
        ),
      ),
    ).toContain("not registered for this provider");

    for (const bad of [
      "",
      "api.datadoghq.eu:8443",
      "user@api.datadoghq.example",
      "api.datadoghq.eu/x",
    ]) {
      expect(
        await message(() =>
          inject(
            { ...request, url: "https://api.datadoghq.com/api/v1/monitor" },
            [{ in: "host", value: "{site}", mode: "replace" }],
            { site: bad },
            allowed,
          ),
        ),
      ).toContain("cannot go in the host");
    }
  });
});

describe("signing a request with a secret", () => {
  // Binance's documented example of a signed request
  // (https://developers.binance.com/docs/binance-spot-api-docs/rest-api/request-security).
  const BINANCE = {
    key: "vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A",
    secret: "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j",
  };
  const binance: Injection[] = [
    { in: "header", name: "X-MBX-APIKEY", value: "{key}" },
    {
      in: "query",
      name: "signature",
      sign: {
        hmac: "sha256",
        secret: "secret",
        over: "{query}",
        encoding: "hex",
      },
    },
  ];
  const order: PreparedRequest = {
    provider: "binance",
    method: "POST",
    url: "https://api.binance.com/api/v3/order?symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559",
    headers: {},
  };

  test("what Binance documents is what is made: the signature of the query", async () => {
    const out = await inject(order, binance, BINANCE);
    expect(out.url).toBe(
      `${order.url}&signature=c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71`,
    );
    expect(out.headers["x-mbx-apikey"]).toBe(BINANCE.key);
  });

  test("OKX signs the time, the method, the path with its query and the body, as base64", async () => {
    // Computed apart with `openssl dgst -sha256 -hmac <secret> -binary | base64`.
    const out = await injected(
      {
        provider: "okx",
        method: "GET",
        url: "https://www.okx.com/api/v5/account/balance?ccy=BTC",
        headers: {},
      },
      [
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
      ],
      redactSecret({ secret: "22582BD0CFF14C41EDBF1AB98506286D" }),
      Date.parse("2020-12-08T09:08:57.715Z"),
    );
    expect(out.headers["ok-access-sign"]).toBe(
      "HiZhvSfMtWJA3uUIVXV3a/bSXNPCWvYFXoGCVS8V4zY=",
    );
  });

  test("a signature can keep the padding of its base64url, as Polymarket's does", async () => {
    // Computed apart with Python's hmac and urlsafe_b64encode, over the algorithm Polymarket
    // documents: the key is the secret decoded from base64url, the message is the timestamp, the
    // method, the path and the body.
    const sign = (over: string) => ({
      in: "header" as const,
      name: "POLY_SIGNATURE",
      sign: {
        hmac: "sha256" as const,
        secret: "secret",
        secretEncoding: "base64url" as const,
        over,
        encoding: "base64url-padded" as const,
      },
    });
    const secret = redactSecret({
      secret: "c2VjcmV0LWtleS1mb3ItdGVzdGluZz8-Pw==",
    });
    const get = await injected(
      {
        provider: "p",
        method: "GET",
        url: "https://clob.p.test/data/orders?next_cursor=MA==",
        headers: {},
      },
      [sign("{now_s}{method}{path}{body}")],
      secret,
      1700000000000,
    );
    expect(get.headers.poly_signature).toBe(
      "Pf3ZktSiDZsRFeuELJzn9WjxAKs_flWK532_9c3y1zs=",
    );
    const post = await injected(
      {
        provider: "p",
        method: "POST",
        url: "https://clob.p.test/order",
        headers: {},
        body: { kind: "json", value: { a: 1 } },
      },
      [sign("{now_s}{method}{path}{body}")],
      secret,
      1700000000000,
    );
    expect(post.headers.poly_signature).toBe(
      "MyqwZgrlNwc-a6nwLMRWjnSfwD0O25FjPuflZsh-dZI=",
    );
  });

  test("nothing about the secret is in what goes wrong", async () => {
    const sign = (over: string, secretEncoding?: "base64"): Injection => ({
      in: "header",
      name: "X-Sig",
      sign: {
        hmac: "sha256",
        secret: "secret",
        over,
        encoding: "hex",
        ...(secretEncoding === undefined ? {} : { secretEncoding }),
      },
    });
    const shown = await message(() =>
      inject(order, [sign("{nothing}")], { secret: "topsecret" }),
    );
    expect(shown).not.toContain("topsecret");
    const bad = await message(() =>
      inject(order, [sign("{query}", "base64")], { secret: "not base64 !" }),
    );
    expect(bad).not.toContain("not base64");
    const binary = await message(() =>
      inject(
        { ...order, body: { kind: "bytes", value: new Uint8Array([1]) } },
        [sign("{body}")],
        { secret: "topsecret" },
      ),
    );
    expect(binary).not.toContain("topsecret");
  });
});
