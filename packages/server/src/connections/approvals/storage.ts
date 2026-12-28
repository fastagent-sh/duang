import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { connectionLinks } from "../links/schema";
import { toLink } from "../links/storage";
import type { ConnectionApproval, ConnectionApprovalStore } from "./approval";
import { connectionApprovals } from "./schema";

export function connectionApprovalStorage(
  db: Database,
): ConnectionApprovalStore {
  return {
    async put(approval) {
      await db.insert(connectionApprovals).values({
        id: approval.id,
        stateHash: approval.stateHash,
        linkId: approval.linkId,
        teamId: approval.teamId,
        provider: approval.provider,
        userId: approval.userId,
        codeVerifier: approval.verifier,
        createdAt: new Date(approval.createdAt),
        expiresAt: new Date(approval.expiresAt),
      });
    },

    async find(stateHash) {
      const [row] = await db
        .select()
        .from(connectionApprovals)
        .innerJoin(
          connectionLinks,
          eq(connectionLinks.id, connectionApprovals.linkId),
        )
        .where(eq(connectionApprovals.stateHash, stateHash));
      if (row === undefined) return undefined;
      const found = row.connection_approvals;
      const approval: ConnectionApproval = {
        id: found.id,
        stateHash: found.stateHash,
        linkId: found.linkId,
        teamId: found.teamId,
        provider: found.provider,
        userId: found.userId,
        verifier: found.codeVerifier,
        createdAt: found.createdAt.getTime(),
        expiresAt: found.expiresAt.getTime(),
        ...(found.usedAt === null ? {} : { usedAt: found.usedAt.getTime() }),
      };
      return { approval, link: toLink(row.connection_links) };
    },

    async use(id, at) {
      const used = await db
        .update(connectionApprovals)
        .set({ usedAt: new Date(at) })
        .where(
          and(
            eq(connectionApprovals.id, id),
            isNull(connectionApprovals.usedAt),
            gt(connectionApprovals.expiresAt, new Date(at)),
          ),
        )
        .returning({ id: connectionApprovals.id });
      return used.length === 1;
    },
  };
}
