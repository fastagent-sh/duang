import { describe, expect, test } from "vitest";
import { search } from "../../test/fixtures";
import {
  type Answered,
  at,
  type FailureRule,
  filled,
  type ProviderDefinition,
} from "../definition/definition";
import { compileProvider } from "./compile";

const other: ProviderDefinition = {
  name: "other-api",
  hosts: ["https://other.example.test"],
  operations: [
    {
      name: "ping",
      meta: {
        summary: "A test operation.",
        description: "An operation made for a test.",
      },
      effect: "read",
      input: { type: "object", properties: {}, additionalProperties: false },
      request: { method: "GET", path: "/ping" },
    },
  ],
};

describe("a no-result rule is not true of an error", () => {
  type Rule = (answered: Answered) => boolean;
  const withRule = (when: Rule, failure?: FailureRule) =>
    compileProvider({
      ...other,
      operations: [
        {
          ...search,
          noResult: { when },
          ...(failure === undefined ? {} : { failure }),
        },
      ],
    });
  const email = ({ response }: Answered) => at(response.body, "email");

  test("a rule on the body alone is refused, since an error has no result in it either", () => {
    expect(() => withRule((a) => (email(a) ?? null) === null)).toThrow(
      /no-result rule .* is true of an error/,
    );
    expect(() => withRule((a) => !filled(email(a)))).toThrow(
      /true of an error/,
    );
  });

  test("an error whose body is empty, or not JSON at all, is tried as well", () => {
    // A rule that says nothing was found when there is no body is true of a gateway's error.
    expect(() => withRule(({ response }) => response.body === null)).toThrow(
      /true of an error/,
    );
    expect(() => withRule(({ response }) => !filled(response.body))).toThrow(
      /true of an error/,
    );
  });
});

describe("host injection", () => {
  const withAuth = (auth: NonNullable<ProviderDefinition["auth"]>) =>
    compileProvider({ ...other, auth });

  test("accepts a tenant subdomain template whose fields are separate from secret injections", () => {
    const compiled = withAuth({
      fields: ["shop", "accessToken"],
      inject: [
        { in: "host", value: "{shop}" },
        {
          in: "header",
          name: "X-Shopify-Access-Token",
          value: "{accessToken}",
        },
      ],
    });
    expect(compiled.auth?.inject).toEqual([
      { in: "host", value: "{shop}" },
      {
        in: "header",
        name: "X-Shopify-Access-Token",
        value: "{accessToken}",
      },
    ]);
  });

  test("refuses malformed host templates, duplicates, and fields shared with secret injections", () => {
    for (const value of [
      "",
      "fixed",
      "{shop}/evil",
      "{shop}:8443",
      "user@{shop}",
      ".{shop}",
      "{shop}.",
      "{shop}..sub",
      "{unknown}",
    ]) {
      expect(() =>
        withAuth({
          fields: ["shop", "token"],
          inject: [
            { in: "host", value },
            { in: "header", name: "Authorization", value: "Bearer {token}" },
          ],
        }),
      ).toThrow();
    }
    expect(() =>
      withAuth({
        fields: ["shop", "token"],
        inject: [
          { in: "host", value: "{shop}" },
          { in: "host", value: "{shop}" },
        ],
      }),
    ).toThrow(/Only one host injection/);
    expect(() =>
      withAuth({
        fields: ["shop", "token"],
        inject: [
          { in: "host", value: "{shop}" },
          { in: "header", name: "X-Shop", value: "{shop}" },
        ],
      }),
    ).toThrow(/cannot also be used in another injection/);
  });

  test("infers secret: false for host-only fields and validates option values", () => {
    const compiled = withAuth({
      fields: [
        {
          name: "region",
          label: "Region",
          options: [
            { value: "us", label: "US Cloud" },
            { value: "eu", label: "EU Cloud" },
          ],
        },
        { name: "key", label: "API key", placeholder: "phx_..." },
      ],
      inject: [
        { in: "host", value: "{region}" },
        { in: "header", name: "Authorization", value: "Bearer {key}" },
      ],
    });
    expect(compiled.auth?.fields).toEqual([
      {
        name: "region",
        secret: false,
        label: "Region",
        options: [
          { value: "us", label: "US Cloud" },
          { value: "eu", label: "EU Cloud" },
        ],
      },
      { name: "key", secret: true, label: "API key", placeholder: "phx_..." },
    ]);
    expect(() =>
      withAuth({
        fields: [
          {
            name: "region",
            options: [{ value: "bad.host", label: "Bad" }],
          },
          "key",
        ],
        inject: [
          { in: "host", value: "{region}" },
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      }),
    ).toThrow(/valid DNS label/);
  });

  test("compiles replace-mode host injections against registered provider hosts and rejects arbitrary hosts", () => {
    const compiled = compileProvider({
      name: "dd",
      hosts: ["https://api.datadoghq.com", "https://api.datadoghq.eu"],
      auth: {
        fields: [
          {
            name: "site",
            label: "Site",
            options: [
              { value: "api.datadoghq.com", label: "US1" },
              { value: "api.datadoghq.eu", label: "EU1" },
            ],
          },
          "key",
        ],
        inject: [
          { in: "host", value: "{site}", mode: "replace" },
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      },
      operations: [],
    });
    expect(compiled.auth?.fields[0]).toEqual({
      name: "site",
      secret: false,
      label: "Site",
      options: [
        { value: "api.datadoghq.com", label: "US1" },
        { value: "api.datadoghq.eu", label: "EU1" },
      ],
    });

    // Missing options allowlist must be refused to prevent free-form SSRF host overrides.
    expect(() =>
      compileProvider({
        name: "dd",
        hosts: ["https://api.datadoghq.com", "https://api.datadoghq.eu"],
        auth: {
          fields: ["site", "key"],
          inject: [
            { in: "host", value: "{site}", mode: "replace" },
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      }),
    ).toThrow(/must declare options/);

    // Option value outside `provider.hosts` must be refused.
    expect(() =>
      compileProvider({
        name: "dd",
        hosts: ["https://api.datadoghq.com"],
        auth: {
          fields: [
            {
              name: "site",
              options: [{ value: "evil.example", label: "Evil" }],
            },
            "key",
          ],
          inject: [
            { in: "host", value: "{site}", mode: "replace" },
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      }),
    ).toThrow(/not a registered provider host/);

    // Non-single-placeholder replace templates must be refused.
    expect(() =>
      compileProvider({
        name: "dd",
        hosts: ["https://api.datadoghq.com"],
        auth: {
          fields: [
            {
              name: "site",
              options: [{ value: "api.datadoghq.com", label: "US1" }],
            },
            "key",
          ],
          inject: [
            { in: "host", value: "{site}.evil.test", mode: "replace" },
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      }),
    ).toThrow(/single declared field placeholder/);

    // Hosts with path prefixes must not be targeted by replace-mode host swaps.
    expect(() =>
      compileProvider({
        name: "dd",
        hosts: ["https://api.datadoghq.com/v1", "https://api.datadoghq.eu/v2"],
        auth: {
          fields: [
            {
              name: "site",
              options: [{ value: "api.datadoghq.eu", label: "EU1" }],
            },
            "key",
          ],
          inject: [
            { in: "host", value: "{site}", mode: "replace" },
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      }),
    ).toThrow(/not a registered provider host/);
  });

  test("compiles tokenExchange and rejects invalid templates or colliding tokenField", () => {
    const compiled = withAuth({
      fields: [
        { name: "appId", secret: false, label: "App ID" },
        { name: "appSecret", secret: true, label: "App Secret" },
      ],
      tokenExchange: {
        url: "https://auth.example.test/token",
        format: "json",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: () => ({ kind: "token", token: "tok", expiresIn: 7200 }),
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    });
    expect(compiled.auth?.tokenExchange?.tokenField).toBe("key");
    expect(compiled.auth?.tokenExchange?.format).toBe("json");

    const trusted = compileProvider(
      {
        name: "acme",
        hosts: ["https://api.example.test"],
        auth: {
          fields: [
            { name: "appId", secret: false },
            { name: "appSecret", secret: true },
          ],
          tokenExchange: {
            url: "https://auth.example.test/token",
            format: "json",
            body: { app_id: "{appId}", app_secret: "{appSecret}" },
            extract: () => ({ kind: "token", token: "tok", expiresIn: 7200 }),
          },
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      },
      { trusted: true },
    );
    expect(trusted.auth?.tokenExchange?.url).toBe(
      "https://auth.example.test/token",
    );

    const prefixed = withAuth({
      fields: ["shop", "clientId", "clientSecret"],
      tokenExchange: {
        url: "https://shop.example.test/oauth/token",
        hostPrefix: "{shop}",
        body: {
          grant_type: "client_credentials",
          client_id: "{clientId}",
          client_secret: "{clientSecret}",
        },
        extract: () => ({ kind: "token", token: "tok", expiresIn: 3600 }),
      },
      inject: [
        { in: "host", value: "{shop}" },
        { in: "header", name: "Authorization", value: "Bearer {key}" },
      ],
    });
    expect(prefixed.auth?.tokenExchange?.hostPrefix).toBe("{shop}");
    expect(prefixed.auth?.fields[0]).toEqual({ name: "shop", secret: false });

    const trustedPrefixed = compileProvider(
      {
        name: "acme",
        hosts: ["https://shop.example.test"],
        auth: {
          fields: ["shop", "clientId", "clientSecret"],
          tokenExchange: {
            url: "https://shop.example.test/oauth/token",
            hostPrefix: "{shop}",
            body: { client_id: "{clientId}", client_secret: "{clientSecret}" },
            extract: () => ({ kind: "token", token: "tok", expiresIn: 3600 }),
          },
          inject: [
            { in: "host", value: "{shop}" },
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      },
      { trusted: true },
    );
    expect(trustedPrefixed.auth?.tokenExchange?.hostPrefix).toBe("{shop}");
    expect(trustedPrefixed.auth?.fields[0]).toEqual({
      name: "shop",
      secret: false,
    });

    for (const badPrefix of ["static", "{missing}", "{shop}/evil"]) {
      expect(() =>
        withAuth({
          fields: ["shop", "clientId", "clientSecret"],
          tokenExchange: {
            url: "https://shop.example.test/oauth/token",
            hostPrefix: badPrefix,
            body: { client_id: "{clientId}", client_secret: "{clientSecret}" },
            extract: () => ({ kind: "token", token: "tok", expiresIn: 3600 }),
          },
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        }),
      ).toThrow();
    }

    expect(() =>
      withAuth({
        fields: ["appId", "appSecret"],
        tokenExchange: {
          url: "https://auth.example.test/token",
          body: { app_id: "{missingField}" },
          extract: () => ({ kind: "unavailable" }),
        },
        inject: [
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      }),
    ).toThrow(/missingField/);

    expect(() =>
      withAuth({
        fields: ["key", "appSecret"],
        tokenExchange: {
          url: "https://auth.example.test/token",
          body: { app_id: "{key}", app_secret: "{appSecret}" },
          extract: () => ({ kind: "unavailable" }),
        },
        inject: [
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      }),
    ).toThrow(/tokenField/);
  });

  test("tokenExchange urlBy picks one endpoint per option and refuses a mismatch", () => {
    const urls = {
      "us.example.test": "https://auth.example.test/token",
      "eu.example.test": "https://auth.example.eu.test/token",
    };
    const options = [
      { value: "us.example.test", label: "US" },
      { value: "eu.example.test", label: "EU" },
    ];
    const auth = (
      overrides: {
        urls?: Record<string, string>;
        url?: string;
        field?: string;
        options?: typeof options;
      } = {},
    ): NonNullable<ProviderDefinition["auth"]> => ({
      fields: [
        { name: "dc", options: overrides.options ?? options },
        { name: "clientSecret", secret: true },
      ],
      tokenExchange: {
        url: overrides.url ?? "https://auth.example.test/token",
        urlBy: {
          field: overrides.field ?? "dc",
          urls: overrides.urls ?? urls,
        },
        body: { client_secret: "{clientSecret}" },
        extract: () => ({ kind: "token", token: "tok", expiresIn: 3600 }),
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    });

    const compiled = withAuth(auth());
    expect(compiled.auth?.tokenExchange?.urlBy?.urls).toEqual(urls);
    // The field names a data center, which is not a secret.
    expect(compiled.auth?.fields[0]?.secret).toBe(false);

    for (const bad of [
      auth({ urls: { "us.example.test": urls["us.example.test"] } }),
      auth({
        urls: { ...urls, "ap.example.test": "https://auth.ap.test/token" },
      }),
      auth({ url: "https://auth.example.eu.test/token" }),
      auth({ field: "missing" }),
      auth({
        urls: {
          ...urls,
          "eu.example.test": "http://auth.example.eu.test/token",
        },
      }),
      auth({ options: [] }),
    ])
      expect(() => withAuth(bad)).toThrow();
  });

  test("compiles dual-mode tokenExchange + team-owned JSON OAuth", () => {
    const compiled = withAuth({
      fields: [
        { name: "appId", secret: false },
        { name: "appSecret", secret: true },
      ],
      tokenExchange: {
        url: "https://auth.example.test/internal",
        format: "json",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: () => ({ kind: "token", token: "t-1", expiresIn: 7200 }),
      },
      oauth: {
        app: "acme-app",
        authorizeUrl: "https://accounts.example.test/authorize",
        tokenUrl: "https://auth.example.test/oauth/token",
        tokenFormat: "json",
        clientOwnership: "team",
        scopes: ["offline_access", "docs:write"],
        scopeSeparator: ",",
        account: {
          url: "https://auth.example.test/me",
          subject: (one) => (one as Record<string, string>).id,
          label: (one) => (one as Record<string, string>).name,
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    });
    expect(compiled.auth?.oauth?.tokenFormat).toBe("json");
    expect(compiled.auth?.oauth?.clientOwnership).toBe("team");
    expect(compiled.auth?.oauth?.scopeSeparator).toBe(",");
    expect(compiled.auth?.tokenExchange?.tokenField).toBe("key");

    // Trusted catalog compilation must preserve both tokenExchange and extended OAuth fields.
    const trusted = compileProvider(
      {
        name: "acme",
        hosts: ["https://api.example.test"],
        auth: {
          fields: [
            { name: "appId", secret: false },
            { name: "appSecret", secret: true },
          ],
          tokenExchange: {
            url: "https://auth.example.test/internal",
            format: "json",
            body: { app_id: "{appId}", app_secret: "{appSecret}" },
            extract: () => ({ kind: "token", token: "t-1", expiresIn: 7200 }),
          },
          oauth: {
            app: "acme-app",
            authorizeUrl: "https://accounts.example.test/authorize",
            tokenUrl: "https://auth.example.test/oauth/token",
            tokenFormat: "json",
            clientOwnership: "team",
            scopes: ["offline_access"],
            scopeSeparator: ",",
            account: {
              url: "https://auth.example.test/me",
              subject: (one) => (one as Record<string, string>).id,
              label: (one) => (one as Record<string, string>).name,
            },
          },
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      },
      { trusted: true },
    );
    expect(trusted.auth?.tokenExchange?.url).toBe(
      "https://auth.example.test/internal",
    );
    expect(trusted.auth?.oauth?.tokenFormat).toBe("json");
    expect(trusted.auth?.oauth?.clientOwnership).toBe("team");
    expect(trusted.auth?.oauth?.scopeSeparator).toBe(",");
  });

  test("compiles GET query and basicAuth tokenExchange and rejects invalid combinations", () => {
    const getCompiled = withAuth({
      fields: ["corpId", "corpSecret"],
      tokenExchange: {
        url: "https://auth.example.test/gettoken",
        method: "GET",
        query: { corpid: "{corpId}", corpsecret: "{corpSecret}" },
        extract: () => ({ kind: "token", token: "tok", expiresIn: 7200 }),
      },
      inject: [{ in: "query", name: "access_token", value: "{key}" }],
    });
    expect(getCompiled.auth?.tokenExchange?.method).toBe("GET");
    expect(getCompiled.auth?.tokenExchange?.query).toEqual({
      corpid: "{corpId}",
      corpsecret: "{corpSecret}",
    });

    const basicCompiled = withAuth({
      fields: ["clientId", "clientSecret"],
      tokenExchange: {
        url: "https://auth.example.test/oauth2/token",
        format: "form",
        basicAuth: { username: "{clientId}", password: "{clientSecret}" },
        body: { grant_type: "client_credentials" },
        extract: () => ({ kind: "token", token: "tok", expiresIn: 32400 }),
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    });
    expect(basicCompiled.auth?.tokenExchange?.basicAuth).toEqual({
      username: "{clientId}",
      password: "{clientSecret}",
    });

    const trusted = compileProvider(
      {
        name: "basic-trusted",
        hosts: ["https://api.example.test"],
        auth: {
          fields: ["clientId", "clientSecret"],
          tokenExchange: {
            url: "https://auth.example.test/oauth2/token",
            format: "form",
            basicAuth: { username: "{clientId}", password: "{clientSecret}" },
            body: { grant_type: "client_credentials" },
            extract: () => ({ kind: "token", token: "tok", expiresIn: 32400 }),
          },
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
        operations: [],
      },
      { trusted: true },
    );
    expect(trusted.auth?.tokenExchange?.basicAuth).toEqual({
      username: "{clientId}",
      password: "{clientSecret}",
    });

    expect(() =>
      withAuth({
        fields: ["corpId", "corpSecret"],
        tokenExchange: {
          url: "https://auth.example.test/gettoken",
          method: "GET",
          query: { corpid: "{corpId}" },
          body: { corpsecret: "{corpSecret}" },
          extract: () => ({ kind: "unavailable" }),
        },
        inject: [{ in: "query", name: "access_token", value: "{key}" }],
      }),
    ).toThrow(/cannot send a body/);

    expect(() =>
      withAuth({
        fields: ["corpId", "corpSecret"],
        tokenExchange: {
          url: "https://auth.example.test/gettoken",
          method: "GET",
          extract: () => ({ kind: "unavailable" }),
        },
        inject: [{ in: "query", name: "access_token", value: "{key}" }],
      }),
    ).toThrow(/requires one or more query parameters/);

    expect(() =>
      withAuth({
        fields: ["clientId", "clientSecret"],
        tokenExchange: {
          url: "https://auth.example.test/oauth2/token",
          basicAuth: { username: "{clientId}", password: "{clientSecret}" },
          headers: { Authorization: "Bearer {clientSecret}" },
          body: { grant_type: "client_credentials" },
          extract: () => ({ kind: "unavailable" }),
        },
        inject: [
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
      }),
    ).toThrow(/cannot be combined with an Authorization header/);
  });
});
