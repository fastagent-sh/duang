import { pgSchema } from "drizzle-orm/pg-core";

/**
 * The tables are kept in two schemas by how much each matters and how much there is of it, so
 * that what is small and cannot be lost can be dumped, moved and restored on its own.
 *
 * `teams` holds who people are and what a team owns: users, teams, keys, credentials,
 * connections, grants. It is small, and the rest of the database depends on it.
 *
 * `calls` holds the record of every call, which is kept for good and is most of the rows. It
 * points at `teams` (a call belongs to a team), and nothing in `teams` points at it: a dump of
 * `teams` is whole without it, and `calls` is restored once `teams` is there.
 */
export const teamsSchema = pgSchema("teams");
export const callsSchema = pgSchema("calls");
