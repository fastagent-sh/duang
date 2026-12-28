import { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestDatabase, type TestDatabase } from "./support/database";

// These hold for every writer, not only the API: the database refuses what breaks them.
let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(async () => {
  await database?.drop();
});

async function connect(): Promise<Client> {
  const client = new Client({ connectionString: database.url });
  await client.connect();
  return client;
}

async function team(id: string, owners: string[], members: string[] = []) {
  const client = await connect();
  try {
    await client.query(
      `INSERT INTO teams."user" (id, name, email, email_verified) VALUES ${[
        ...owners,
        ...members,
      ]
        .map((u) => `('${u}', '${u}', '${u}@example.test', true)`)
        .join(",")}`,
    );
    await client.query(
      `INSERT INTO teams.organization (id, name, slug, created_at) VALUES ('${id}', '${id}', '${id}', now())`,
    );
    await client.query(
      `INSERT INTO teams.member (id, organization_id, user_id, role, created_at) VALUES ${[
        ...owners.map((u) => `('m-${u}', '${id}', '${u}', 'owner', now())`),
        ...members.map((u) => `('m-${u}', '${id}', '${u}', 'member', now())`),
      ].join(",")}`,
    );
  } finally {
    await client.end();
  }
}

test("two owners leaving at the same moment cannot leave a team without an owner", async () => {
  await team("race", ["race-a", "race-b"]);
  const [first, second] = [await connect(), await connect()];
  try {
    await first.query("BEGIN");
    await second.query("BEGIN");
    await first.query("DELETE FROM teams.member WHERE id = 'm-race-a'");
    await second.query("DELETE FROM teams.member WHERE id = 'm-race-b'");
    const outcomes = await Promise.allSettled([
      first.query("COMMIT"),
      second.query("COMMIT"),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    const refused = outcomes.find((outcome) => outcome.status === "rejected");
    expect(refused).toMatchObject({
      reason: { code: "23514", constraint: "team_requires_owner" },
    });
    const left = await first.query(
      "SELECT count(*)::int AS owners FROM teams.member WHERE organization_id = 'race' AND role = 'owner'",
    );
    expect(left.rows[0].owners).toBe(1);
  } finally {
    await first.end();
    await second.end();
  }
});

test("deleting a whole team removes its owners with it", async () => {
  await team("gone", ["gone-a"], ["gone-b"]);
  const client = await connect();
  try {
    await client.query("DELETE FROM teams.organization WHERE id = 'gone'");
    const left = await client.query(
      "SELECT count(*)::int AS n FROM teams.member WHERE organization_id = 'gone'",
    );
    expect(left.rows[0].n).toBe(0);
  } finally {
    await client.end();
  }
});

test("a person is a member of a team once", async () => {
  await team("once", ["once-a"]);
  const client = await connect();
  try {
    await expect(
      client.query(
        `INSERT INTO teams.member (id, organization_id, user_id, role, created_at)
        VALUES ('dup', 'once', 'once-a', 'member', now())`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
  } finally {
    await client.end();
  }
});
