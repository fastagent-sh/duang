import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { TeamError } from "../error";
import {
  member,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  user,
} from "../schema";
import { type Grants, grantRef, type TeamGrantsPort } from "./grant";
import { grantEvents } from "./schema";
import { ACCESS_TOKEN_PREFIX, hashToken } from "./token";

/**
 * Grants as Better Auth's provider keeps them. An access token is its row, and the row is read
 * again on each request: that is what lets a change end it at once. `resource` is the MCP
 * server's name, which the token must be for.
 */
export function grantStorage(database: Database, resource: string): Grants {
  return {
    async authenticate(token) {
      const [found] = await database
        .select({
          grantId: oauthConsent.id,
          teamId: oauthAccessToken.referenceId,
        })
        .from(oauthAccessToken)
        // The approval is what the token was given under, and it stands until it is withdrawn.
        .innerJoin(
          oauthConsent,
          and(
            eq(oauthConsent.clientId, oauthAccessToken.clientId),
            eq(oauthConsent.userId, oauthAccessToken.userId),
            eq(oauthConsent.referenceId, oauthAccessToken.referenceId),
          ),
        )
        // The person is still in the team, and may still sign in.
        .innerJoin(
          member,
          and(
            eq(member.userId, oauthAccessToken.userId),
            eq(member.organizationId, oauthAccessToken.referenceId),
          ),
        )
        .innerJoin(user, eq(user.id, member.userId))
        .innerJoin(
          oauthClient,
          eq(oauthClient.clientId, oauthAccessToken.clientId),
        )
        .where(
          and(
            // The prefix is for those who hold the token, and is not part of what is kept.
            eq(
              oauthAccessToken.token,
              await hashToken(token.slice(ACCESS_TOKEN_PREFIX.length)),
            ),
            isNull(oauthAccessToken.revoked),
            gt(oauthAccessToken.expiresAt, sql`now()`),
            // A client asks for the resource when it asks for the token; one that did not is
            // given a token that is for the only resource there is.
            or(
              isNull(oauthAccessToken.resources),
              sql`${resource} = any(${oauthAccessToken.resources})`,
            ),
            sql`'mcp' = any(${oauthAccessToken.scopes})`,
            or(isNull(oauthClient.disabled), eq(oauthClient.disabled, false)),
            or(isNull(user.banned), eq(user.banned, false)),
          ),
        )
        .limit(1);
      if (found?.teamId == null) return undefined;
      return {
        kind: "key",
        keyId: grantRef(found.grantId),
        teamId: found.teamId,
      };
    },
  };
}

/** The team's approvals, and their withdrawal, in one transaction with the record of it. */
export function teamGrantStorage(database: Database): TeamGrantsPort {
  return {
    async list(teamId) {
      const rows = await database
        .select({
          id: oauthConsent.id,
          clientId: oauthConsent.clientId,
          clientName: oauthClient.name,
          userId: user.id,
          userName: user.name,
          approvedAt: oauthConsent.createdAt,
        })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .innerJoin(user, eq(user.id, oauthConsent.userId))
        .where(eq(oauthConsent.referenceId, teamId))
        .orderBy(oauthConsent.createdAt, oauthConsent.id);
      return rows.map((row) => ({
        id: row.id,
        client: { id: row.clientId, name: row.clientName ?? "" },
        person: { id: row.userId, name: row.userName },
        approvedAt: row.approvedAt,
      }));
    },
    async ownerOf(teamId, grantId) {
      const [found] = await database
        .select({ userId: oauthConsent.userId })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.id, grantId),
            eq(oauthConsent.referenceId, teamId),
          ),
        );
      return found?.userId ?? undefined;
    },
    async revoke(actorId, teamId, grantId) {
      await database.transaction(async (tx) => {
        // The approval goes first: what is given under it cannot be issued once it is gone.
        const [gone] = await tx
          .delete(oauthConsent)
          .where(
            and(
              eq(oauthConsent.id, grantId),
              eq(oauthConsent.referenceId, teamId),
            ),
          )
          .returning({
            clientId: oauthConsent.clientId,
            userId: oauthConsent.userId,
          });
        if (gone?.userId == null) throw new TeamError({ code: "not_found" });
        const person = gone.userId;
        await tx
          .delete(oauthAccessToken)
          .where(
            and(
              eq(oauthAccessToken.clientId, gone.clientId),
              eq(oauthAccessToken.userId, person),
              eq(oauthAccessToken.referenceId, teamId),
            ),
          );
        await tx
          .delete(oauthRefreshToken)
          .where(
            and(
              eq(oauthRefreshToken.clientId, gone.clientId),
              eq(oauthRefreshToken.userId, person),
              eq(oauthRefreshToken.referenceId, teamId),
            ),
          );
        const [client] = await tx
          .select({ name: oauthClient.name })
          .from(oauthClient)
          .where(eq(oauthClient.clientId, gone.clientId));
        await tx.insert(grantEvents).values({
          teamId,
          grantId,
          userId: person,
          clientId: gone.clientId,
          clientName: client?.name ?? "",
          actorId,
          action: "revoked",
        });
      });
    },
  };
}
