import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import management from "@duang-ai/api/management-openapi";
import contract from "@duang-ai/api/openapi";
import { definitions as capabilityDefinitions } from "@duang-ai/capabilities";
import { compileCapability } from "@duang-ai/engine/compile";
import { Catalog, SUBJECTS, TOPICS } from "@duang-ai/engine/definition";
import type { MicroUsd } from "@duang-ai/engine/money";
import { classify } from "@duang-ai/engine/response";
import {
  Anonymizer,
  namesPeople,
  withoutRealExamples,
} from "@duang-ai/providers/anonymize";
import { checkLogo, staleProviders } from "@duang-ai/providers/check";
import { expect, test } from "vitest";
import type { ConnectionStore } from "../src/connections/store";
import { CLIENT_RESULT_TOKENS, tokensOf } from "../src/discovery/budget";
import { type DiscoverRequest, discover } from "../src/discovery/discover";
import type { DiscoveryServices } from "../src/discovery/find";
import { inspect } from "../src/discovery/inspect";
import { checkCapabilityOrder } from "../src/lib/capability-order";
import { cursorKey } from "../src/lib/cursor";
import {
  catalogCapabilities,
  catalogProviders,
} from "../src/providers/catalog";

// The server compiles what it ships as trusted, which skips the checks of each input schema and each
// example. Each provider is held to them by `bun run providers:check`, which stamps it with what it
// was checked with; this fails for one that has changed since, so that none is shipped unchecked.
test("every provider has been checked since it last changed", () => {
  expect(staleProviders(), "run `bun run providers:check`").toEqual([]);
});

test("every capability in the catalog passes full definition validation", () => {
  for (const definition of capabilityDefinitions) {
    expect(() => compileCapability(definition), definition.name).not.toThrow();
  }
});

test("every provider in the catalog says what it is, and every operation says what it does and how to start", () => {
  for (const provider of catalogProviders) {
    expect(provider.meta?.summary, provider.name).toBeTruthy();
    // An example that the operation would refuse does not compile, so each is one that works.
    for (const operation of provider.operations)
      expect(operation.examples?.length ?? 0, operation.id).toBeGreaterThan(0);
  }
});

test("every provider in the catalog is listed under what it is for, says whether it is data or an app, and has its mark", () => {
  for (const provider of catalogProviders) {
    expect(provider.meta?.topics?.length, provider.name).toBeGreaterThan(0);
    expect(provider.meta?.kind, provider.name).toBeDefined();
    expect(provider.meta?.logo, provider.name).toBeDefined();
    expect(() => checkLogo(provider.name, provider.meta?.logo)).not.toThrow();
  }
});

test("every capability in the catalog says what a person asks for it by", () => {
  for (const capability of Catalog.load(
    [...catalogProviders],
    [...catalogCapabilities],
  ).capabilities)
    expect(capability.meta.title, capability.name).toBeTruthy();
});

test("an app serves no capability, which is for data providers that can stand for one another", () => {
  const loaded = Catalog.load([...catalogProviders], [...catalogCapabilities]);
  for (const provider of loaded.providers)
    if (provider.meta?.kind === "app")
      for (const operation of provider.operations)
        expect(operation.capability, operation.id).toBeUndefined();
});

test("no app provider marks a healthy connection credential_refused on a generic HTTP 403", () => {
  const offending: string[] = [];
  for (const provider of catalogProviders) {
    if (provider.meta?.kind !== "app") continue;
    const operation = provider.operations[0];
    if (operation === undefined) continue;
    const result = classify(
      operation,
      { path: {}, query: {}, headers: {} },
      { status: 403, headers: {}, body: { message: "forbidden" } },
    );
    if (result.kind === "failed" && result.error === "credential_refused") {
      offending.push(provider.name);
    }
  }
  expect(offending).toEqual([]);
});

test("every multi-field app provider labels its auth fields for the connect form", () => {
  const unlabeled: string[] = [];
  for (const provider of catalogProviders) {
    if (provider.meta?.kind !== "app") continue;
    const fields = provider.auth?.fields ?? [];
    if (fields.length <= 1) continue;
    for (const field of fields) {
      if (field.label === undefined || field.label.trim() === "") {
        unlabeled.push(`${provider.name}.${field.name}`);
      }
    }
  }
  expect(unlabeled).toEqual([]);
});

test("a provider that groups its operations groups every one of them", () => {
  for (const provider of catalogProviders) {
    const grouped = provider.operations.filter((one) => one.meta.group);
    expect(
      grouped.length === 0 || grouped.length === provider.operations.length,
      provider.name,
    ).toBe(true);
  }
});

test("the management API names the topics a provider can be under", () => {
  const { schemas } = management.components;
  expect(schemas.ConnectableProvider.properties.topics.items.enum).toEqual([
    ...TOPICS,
  ]);
  expect(schemas.TeamProvider.properties.topics.items.enum).toEqual([
    ...TOPICS,
  ]);
});

test("the management API names the subjects a capability can be about", () => {
  const { schemas } = management.components;
  expect(schemas.CapabilitySummary.properties.subject.enum).toEqual([
    ...SUBJECTS,
  ]);
  expect(schemas.CapabilityDetail.properties.subject.enum).toEqual([
    ...SUBJECTS,
  ]);
});

test("the public API names the topics that discover can be asked for", () => {
  const parameters = contract.paths["/v1/discover"].get.parameters;
  expect(parameters.find((one) => one.name === "topic")?.schema).toMatchObject({
    type: "string",
    enum: [...TOPICS],
  });
  const { schemas } = contract.components;
  expect(schemas.MapTopic.properties.topic.enum).toEqual([...TOPICS]);
});

const testCursorKey = cursorKey(new Uint8Array(32).fill(7));

/** What discover gives of the catalog as it ships, to a team that has connected nothing. */
async function discoverCatalog(
  asked: Partial<DiscoverRequest>,
  connections: readonly {
    readonly id: string;
    readonly provider: string;
    readonly name: string;
    readonly state: "active" | "needs_authorization";
    readonly isDefault?: boolean;
  }[] = [],
  team?: DiscoveryServices["team"],
) {
  const found = await discover(
    {
      ...(team === undefined ? {} : { team }),
      providers: {
        find: async (_team, name) => {
          const provider = catalogProviders.find((one) => one.name === name);
          return provider && { provider, source: "catalog" };
        },
        list: async () =>
          catalogProviders.map((provider) => ({
            provider,
            source: "catalog" as const,
          })),
      },
      connections: {
        list: async () =>
          connections.map((conn) => ({
            teamId: "team",
            provider: conn.provider,
            defaultId: conn.isDefault ? conn.id : undefined,
            revision: 1,
            entries: [
              {
                id: conn.id,
                teamId: "team",
                provider: conn.provider,
                name: conn.name,
                authorization: { kind: "api_key" as const, secretRef: "ref" },
                createdBy: "member",
                createdAt: 0,
                state:
                  conn.state === "active"
                    ? { kind: "active" as const }
                    : {
                        kind: "needs_authorization" as const,
                        reason: "credential_refused" as const,
                      },
              },
            ],
          })),
      } as unknown as ConnectionStore,
      capabilities: catalogCapabilities,
      cursorKey: await testCursorKey,
    },
    "team",
    { limit: 200, ...asked },
  );
  if (found.kind !== "found")
    throw new Error(`Nothing for ${JSON.stringify(asked)}`);
  return found.result;
}

// A level is given whole, and only the level below it is left out when it would not fit: so each
// level must fit one answer without it. A topic's providers never come with what they have.
test("root discover fits within one answer and topic discover reports live provider and capability states", async () => {
  const connections: readonly {
    id: string;
    provider: string;
    name: string;
    state: "active" | "needs_authorization";
  }[] = [
    { id: "conn_1", provider: "github", name: "work", state: "active" },
    {
      id: "conn_2",
      provider: "slack",
      name: "expired",
      state: "needs_authorization",
    },
  ];
  const root = await discoverCatalog({}, connections);
  expect("topics" in root).toBe(true);
  if (!("topics" in root)) return;
  expect(tokensOf(root)).toBeLessThanOrEqual(CLIENT_RESULT_TOKENS);
  for (const topic of root.topics) {
    const hasNamed =
      topic.capabilities !== undefined && topic.providers !== undefined;
    const hasCounts =
      topic.capability_count !== undefined &&
      topic.provider_count !== undefined;
    expect(hasNamed || hasCounts, topic.topic).toBe(true);
  }

  const topicsToInspect = [
    "code",
    "messaging",
    "productivity",
    "crypto",
    "prediction-markets",
    "gtm",
  ] as const;
  const providers = new Map<
    string,
    { readonly name: string; readonly kind: string; readonly state: string }
  >();
  let gtmCapabilities:
    | readonly { readonly id: string; readonly state: string }[]
    | undefined;
  for (const topic of topicsToInspect) {
    const view = await discoverCatalog({ topic }, connections);
    expect("capabilities" in view && "providers" in view, topic).toBe(true);
    if (!("capabilities" in view && "providers" in view)) continue;
    expect(tokensOf(view), topic).toBeLessThanOrEqual(CLIENT_RESULT_TOKENS);
    for (const one of view.providers) providers.set(one.name, one);
    if (topic === "gtm") gtmCapabilities = view.capabilities;
  }

  expect(providers.get("github")).toMatchObject({
    kind: "app",
    state: "connected",
  });
  expect(providers.get("slack")?.state).toBe("stopped");
  expect(providers.get("linear")?.state).toBe("not_connected");
  // Providers with free public operations alongside authenticated ones are usable right away.
  for (const name of ["binance", "okx", "polymarket", "defillama"])
    expect(providers.get(name)?.state, name).toBe("free");
  // Nothing here serves it without an account: no deployment account, and the team connected none.
  expect(
    gtmCapabilities?.find((one) => one.id === "people.email.find")?.state,
  ).toBe("not_set_up");
});

// A person acting for a team through a client sees nothing that says which team it is, or what it
// has left: the root says, when the deployment can.
test("root discover says which team asks and its balance, only at the root and only when the deployment knows", async () => {
  const root = await discoverCatalog({}, [], async () => ({
    name: "Acme",
    balance: 1_500_000 as MicroUsd,
  }));
  expect("team" in root && root.team).toEqual({
    id: "team",
    name: "Acme",
    balance_usd: "1.5",
  });
  expect("team" in (await discoverCatalog({}))).toBe(false);
  expect(
    "team" in
      (await discoverCatalog({ topic: "gtm" }, [], async () => ({
        name: "Acme",
      }))),
  ).toBe(false);
});

test("inspect of a capability reports which serving operations support cursor pagination", async () => {
  const detail = await inspect(
    {
      providers: {
        find: async (_team, name) => {
          const provider = catalogProviders.find((one) => one.name === name);
          return provider && { provider, source: "catalog" };
        },
        list: async () =>
          catalogProviders.map((provider) => ({
            provider,
            source: "catalog" as const,
          })),
      },
      connections: {
        list: async () => [],
      } as unknown as ConnectionStore,
      capabilities: catalogCapabilities,
      cursorKey: await testCursorKey,
    },
    "team",
    "crypto.candles",
  );
  expect(detail.kind).toBe("ok");
  if (detail.kind !== "ok" || detail.result.object !== "capability") return;
  const byProvider = new Map(
    detail.result.operations.map((op) => [op.provider.name, op.paginated]),
  );
  expect(byProvider.get("binance")).toBe(true);
  expect(byProvider.get("okx")).toBe(true);
  expect(byProvider.get("yahoo-finance")).toBe(false);
});

test("discover returns didYouMean on close provider, topic, and group misses", async () => {
  const services: DiscoveryServices = {
    providers: {
      find: async (_team, name) => {
        const provider = catalogProviders.find((one) => one.name === name);
        return provider && { provider, source: "catalog" };
      },
      list: async () =>
        catalogProviders.map((provider) => ({
          provider,
          source: "catalog" as const,
        })),
    },
    connections: { list: async () => [] } as unknown as ConnectionStore,
    capabilities: catalogCapabilities,
    cursorKey: await testCursorKey,
  };

  const missProvider = await discover(services, "team", {
    provider: "binanc",
    limit: 50,
  });
  expect(missProvider).toEqual({
    kind: "not_found",
    didYouMean: ["binance"],
  });

  const missTopic = await discover(services, "team", {
    provider: "crpyto",
    limit: 50,
  });
  expect(missTopic.kind).toBe("not_found");
  if (missTopic.kind === "not_found")
    expect(missTopic.didYouMean).toContain("crypto");

  // Case-only difference on a group resolves directly to its canonical name.
  const hitGroupCase = await discover(services, "team", {
    provider: "binance",
    group: "spot",
    limit: 50,
  });
  expect(hitGroupCase.kind).toBe("found");
  if (hitGroupCase.kind === "found" && "group" in hitGroupCase.result)
    expect(hitGroupCase.result.group).toBe("Spot");

  const missGroupTypo = await discover(services, "team", {
    provider: "binance",
    group: "spott",
    limit: 50,
  });
  expect(missGroupTypo).toEqual({
    kind: "not_found",
    didYouMean: ["Spot"],
  });

  const missFar = await discover(services, "team", {
    provider: "zzzzzz-unrelated",
    limit: 50,
  });
  expect(missFar).toEqual({ kind: "not_found" });
});

test("each topic, and each provider's groups, fit one answer", async () => {
  for (const topic of TOPICS) {
    const found = await discoverCatalog({ topic });
    expect(tokensOf(found), topic).toBeLessThanOrEqual(CLIENT_RESULT_TOKENS);
    for (const provider of "providers" in found ? found.providers : [])
      expect(
        "group_count" in provider || "operation_count" in provider,
        provider.name,
      ).toBe(true);
  }
  for (const provider of catalogProviders) {
    const found = await discoverCatalog({ provider: provider.name });
    expect(tokensOf(found), provider.name).toBeLessThanOrEqual(
      CLIENT_RESULT_TOKENS,
    );
    // A provider that does not group its operations has them all on one page: one that has too
    // many for that groups them.
    if (!("groups" in found))
      expect("next" in found && found.next, provider.name).toBeNull();
  }
});

// A GET that is not a read: it runs a job that costs money, or reveals what a supplier charges for.
// Any other GET that writes is a mistake in a definition, and is added here only after a review.
const GET_THAT_ACTS = new Set([
  "api.apify.com/v2/actors/{actorId}/run-sync",
  "api.apify.com/v2/actors/{actorId}/run-sync-get-dataset-items",
  "api.apify.com/v2/actor-tasks/{actorTaskId}/run-sync",
  "api.apify.com/v2/actor-tasks/{actorTaskId}/run-sync-get-dataset-items",
  "www.tryfundable.ai/api/v1/person/email",
  "www.tryfundable.ai/api/v1/person/phone",
]);

test("an operation that is a GET is a read in every provider, unless it is one that acts", () => {
  for (const provider of catalogProviders)
    for (const found of provider.operations)
      if (found.request.method === "GET")
        expect(found.effect, found.id).toBe(
          GET_THAT_ACTS.has(found.id) ? "write" : "read",
        );
});

// A provider left out of a capability's order, or one that is not there any more, would not stop
// anything: the call would go to a different provider than the deployment said, or to the next.
test("an order of providers that does not fit the catalog is refused, and says what is wrong", () => {
  const loaded = Catalog.load([...catalogProviders], [...catalogCapabilities]);
  const serving = [
    ...new Set(
      loaded.serving("web.page.read").map((operation) => operation.provider),
    ),
  ];
  const [first = "", ...rest] = serving;
  expect(rest.length).toBeGreaterThan(0);
  const refused = (order: Record<string, readonly string[]>) => () =>
    checkCapabilityOrder(loaded, order);
  expect(refused({ "web.page.read": [...rest, first] })).not.toThrow();
  expect(refused({ "web.page.read": rest })).toThrow(`does not list ${first}`);
  expect(refused({ "web.page.read": [...serving, "nobody"] })).toThrow(
    "lists nobody, which do not serve it",
  );
  expect(refused({ "web.page.read": [...serving, first] })).toThrow(
    `lists ${first} twice`,
  );
  expect(refused({ "web.no.such": serving })).toThrow(
    "web.no.such is not a capability",
  );
});

// What the repository holds is published, so it holds nothing of a real person. A recording is as
// `record.ts` of its provider writes it, through `anonymize.ts`; running that again changes nothing.
test("every recording is anonymized", () => {
  const root = resolve(import.meta.dirname, "../../../providers");
  const named: string[] = [];
  for (const provider of readdirSync(root).filter(namesPeople)) {
    const directory = resolve(root, provider, "fixtures");
    if (!existsSync(directory)) continue;
    for (const file of readdirSync(directory)) {
      const given = JSON.parse(readFileSync(resolve(directory, file), "utf8"));
      if (!isDeepStrictEqual(new Anonymizer().fixture(provider, given), given))
        named.push(`${provider}/fixtures/${file}`);
    }
  }
  expect(named, "write these through providers/anonymize.ts").toEqual([]);
});

test("no file holds an address that could be somebody's", () => {
  const root = resolve(import.meta.dirname, "../../..");
  const listed = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { cwd: root, maxBuffer: 1 << 26 },
  );
  // An email of a domain that is nobody's, and a professional profile that is made up.
  const email =
    /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|org|net|io|ai|co|dev|app|eu|so))(?![A-Za-z0-9.-])/g;
  const profile = /linkedin\.com(?:\/|%2F)in(?:\/|%2F)([A-Za-z0-9_-]+)/g;
  const found: string[] = [];
  for (const file of listed.toString().split("\n")) {
    if (
      file === "" ||
      /(\.(png|jpe?g|ico|woff2|lock)|LICENSE|logo\.ts)$/.test(file)
    )
      continue;
    const path = resolve(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    // Besides made-up ones: duang's own, and a mailbox no one has, which a verification is
    // recorded with.
    for (const [address, domain] of text.matchAll(email))
      if (
        !address.startsWith("zxqvbnm") &&
        !/(^|\.)(example\.(com|org|net)|duang\.ai)$/.test(domain as string)
      )
        found.push(`${file}: ${address}`);
    for (const [address, name] of text.matchAll(profile))
      if (
        !/^(jane-doe-example|example-person|sample|john-doe|zxqvbnm)/.test(
          name as string,
        )
      )
        found.push(`${file}: ${address}`);
  }
  expect(found.slice(0, 40), "use a made-up address").toEqual([]);
});

test("no example leads to a real account or post", () => {
  const root = resolve(import.meta.dirname, "../../..");
  const listed = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { cwd: root, maxBuffer: 1 << 26 },
  );
  const found: string[] = [];
  for (const file of listed.toString().split("\n")) {
    // Recordings have their own check above; the rules themselves name what they take out.
    if (
      file === "" ||
      file.includes("/fixtures/") ||
      /(\.(png|jpe?g|ico|woff2|lock)|LICENSE|logo\.ts|anonymize\.ts)$/.test(
        file,
      )
    )
      continue;
    const path = resolve(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    if (withoutRealExamples(file, text) !== text) found.push(file);
  }
  expect(found, "write these through withoutRealExamples").toEqual([]);
});
