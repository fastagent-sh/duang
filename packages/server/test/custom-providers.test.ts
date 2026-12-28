import { expect, test } from "vitest";
import { type Harness, useHarness } from "./support/harness";
import { json, startTeam } from "./support/teams";

const harness = useHarness();

const ACME = {
  name: "acme-api",
  base_url: "https://api.acme.example/v1",
  inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
};

function register(
  h: Harness,
  teamId: string,
  cookie: string,
  body: unknown = ACME,
) {
  return h.post(`/v1/teams/${teamId}/providers`, body, { cookie });
}

async function names(h: Harness, teamId: string, cookie: string) {
  const response = await h.get(`/v1/teams/${teamId}/providers?custom=true`, {
    cookie,
  });
  return (
    await json<{ providers: { name: string }[] }>(response)
  ).providers.map((provider) => provider.name);
}

// The console has the catalog's providers as a file, so a provider the team registered, which is in
// no file, has to come whole in the statuses or the team's own provider is not on the page.
test("the statuses carry a provider the team registered whole, and the catalog's only how the team stands", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  expect((await register(h, teamId, owner.cookie)).status).toBe(201);
  const response = await h.get(`/v1/teams/${teamId}/providers/status`, {
    cookie: owner.cookie,
  });
  const { statuses } = await json<{ statuses: Record<string, unknown>[] }>(
    response,
  );
  expect(statuses.find((one) => one.name === "acme-api")).toMatchObject({
    custom: true,
    kind: "app",
    state: "free",
    title: "acme-api",
    registration: {
      base_url: ACME.base_url,
      inject: ACME.inject,
    },
  });
  expect(statuses.find((one) => one.name === "serper")).toEqual({
    name: "serper",
    connection: { state: "none" },
    state: "not_connected",
  });
});

test("providers lists both catalog and custom providers, filters by custom=true, and refuses deleting catalog providers", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  expect((await register(h, teamId, owner.cookie)).status).toBe(201);

  const all = await json<{
    providers: { name: string; custom: boolean; registration?: unknown }[];
  }>(await h.get(`/v1/teams/${teamId}/providers`, { cookie: owner.cookie }));
  expect(all.providers.find((one) => one.name === "serper")).toMatchObject({
    custom: false,
  });
  expect(all.providers.find((one) => one.name === "acme-api")).toMatchObject({
    custom: true,
    registration: { base_url: ACME.base_url },
  });

  const onlyCustom = await json<{ providers: { name: string }[] }>(
    await h.get(`/v1/teams/${teamId}/providers?custom=true`, {
      cookie: owner.cookie,
    }),
  );
  expect(onlyCustom.providers.map((one) => one.name)).toEqual(["acme-api"]);

  expect(
    (
      await h.delete(`/v1/teams/${teamId}/providers/serper`, {
        cookie: owner.cookie,
      })
    ).status,
  ).toBe(404);
});

test("refuses reserved provider names that collide with duang or the status route", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  for (const name of ["duang", "status"]) {
    const response = await register(h, teamId, owner.cookie, {
      ...ACME,
      name,
    });
    expect(response.status).toBe(400);
    expect(await json(response)).toEqual({
      error: "invalid_request",
      field: "name",
    });
  }
});

test("two members registering overlapping addresses at once get one provider between them", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const responses = await Promise.all(
    ["one", "two", "three", "four"].map((name) =>
      register(h, teamId, owner.cookie, { ...ACME, name }),
    ),
  );
  expect(responses.map((response) => response.status).sort()).toEqual([
    201, 409, 409, 409,
  ]);
  expect(await names(h, teamId, owner.cookie)).toHaveLength(1);
});
