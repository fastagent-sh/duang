import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { Database } from "../../lib/database";
import type { ConnectionLink, ConnectionLinkStore } from "./link";
import { connectionLinks } from "./schema";

type Row = typeof connectionLinks.$inferSelect;

export function toLink(row: Row): ConnectionLink {
  return {
    id: row.id,
    token: row.token,
    teamId: row.teamId,
    provider: row.provider,
    createdBy: row.createdBy,
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
    ...(row.repairs === null ? {} : { repairs: row.repairs }),
    ...(row.wanted === null ? {} : { wanted: row.wanted }),
    ...(row.closedAt === null || row.connectionId === null
      ? {}
      : {
          closed: {
            at: row.closedAt.getTime(),
            connectionId: row.connectionId,
          },
        }),
  };
}

// The same grouping as the unique index: a link that adds is one thing, and each connection it
// could repair is another.
function repairsIs(repairs: string | undefined) {
  return repairs === undefined
    ? isNull(connectionLinks.repairs)
    : eq(connectionLinks.repairs, repairs);
}

export function connectionLinkStorage(db: Database): ConnectionLinkStore {
  return {
    async open(candidate) {
      return db.transaction(async (tx) => {
        // A link nobody used before it ran out has no history worth keeping, and would otherwise
        // be the one pending link that the next caller is handed.
        await tx
          .delete(connectionLinks)
          .where(
            and(
              eq(connectionLinks.teamId, candidate.teamId),
              eq(connectionLinks.provider, candidate.provider),
              repairsIs(candidate.repairs),
              isNull(connectionLinks.closedAt),
              lte(connectionLinks.expiresAt, new Date(candidate.createdAt)),
            ),
          );
        const created = await tx
          .insert(connectionLinks)
          .values({
            id: candidate.id,
            token: candidate.token,
            teamId: candidate.teamId,
            provider: candidate.provider,
            createdBy: candidate.createdBy,
            createdAt: new Date(candidate.createdAt),
            expiresAt: new Date(candidate.expiresAt),
            repairs: candidate.repairs ?? null,
            wanted: candidate.wanted ?? null,
          })
          .onConflictDoNothing()
          .returning();
        const [made] = created;
        if (made) return { link: toLink(made), reused: false };
        const [existing] = await tx
          .select()
          .from(connectionLinks)
          .where(
            and(
              eq(connectionLinks.teamId, candidate.teamId),
              eq(connectionLinks.provider, candidate.provider),
              repairsIs(candidate.repairs),
              isNull(connectionLinks.closedAt),
            ),
          );
        if (!existing) throw new Error("A pending connection link vanished");
        // The link is the team's one for this provider, so it says what the latest call wanted.
        if (
          candidate.wanted === undefined ||
          existing.wanted === candidate.wanted
        )
          return { link: toLink(existing), reused: true };
        const [updated] = await tx
          .update(connectionLinks)
          .set({ wanted: candidate.wanted })
          .where(eq(connectionLinks.id, existing.id))
          .returning();
        return { link: toLink(updated ?? existing), reused: true };
      });
    },

    async find(token) {
      const [row] = await db
        .select()
        .from(connectionLinks)
        .where(eq(connectionLinks.token, token));
      return row && toLink(row);
    },

    async claim(link, connectionId, at, aliveAt = at) {
      const claimed = await db
        .update(connectionLinks)
        .set({ closedAt: new Date(at), connectionId })
        .where(
          and(
            eq(connectionLinks.id, link.id),
            isNull(connectionLinks.closedAt),
            // An expired link is not used up by a late attempt.
            gt(connectionLinks.expiresAt, new Date(aliveAt)),
          ),
        )
        .returning({ id: connectionLinks.id });
      return claimed.length === 1;
    },
  };
}
