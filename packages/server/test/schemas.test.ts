import { expect, test } from "vitest";
import { useHarness } from "./support/harness";

const harness = useHarness();

// What is in `teams` is dumped, moved and restored without `calls`, and nothing may be in
// `public`, which a hosted database can serve to anyone who holds its public key.
test("every table is in teams or calls, and nothing in teams points at calls", async () => {
  const h = harness();
  const tables = await h.rows(
    `SELECT schemaname FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'drizzle')`,
  );
  expect([...new Set(tables.map((row) => row.schemaname))].sort()).toEqual([
    "calls",
    "teams",
  ]);
  const toCalls = await h.rows(
    `SELECT conrelid::regclass::text AS from_table, confrelid::regclass::text AS to_table
       FROM pg_constraint
      WHERE contype = 'f'
        AND connamespace = 'teams'::regnamespace
        AND confrelid::regclass::text LIKE 'calls.%'`,
  );
  expect(toCalls).toEqual([]);
  // The other way is the one that exists: a call belongs to a team.
  const fromCalls = await h.rows(
    `SELECT 1 FROM pg_constraint
      WHERE contype = 'f'
        AND connamespace = 'calls'::regnamespace
        AND confrelid::regclass::text LIKE 'teams.%'`,
  );
  expect(fromCalls.length).toBeGreaterThan(0);
});
