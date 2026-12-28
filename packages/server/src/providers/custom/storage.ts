import type { Injection } from "@duang-ai/engine/definition";
import type { ImportedOperation } from "@duang-ai/engine/openapi";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { user } from "../../teams/schema";
import type { CustomProviderInput } from "./provider";
import { customProvider } from "./provider";
import type {
  CustomProviderStore,
  ListedCustomProvider,
  StoredCustomProvider,
} from "./registry";
import { customProviders } from "./schema";

type Row = typeof customProviders.$inferSelect;

function toStored(row: Row): StoredCustomProvider {
  const input: CustomProviderInput = {
    name: row.name,
    baseUrl: row.baseUrl,
    ...(row.fields === null ? {} : { fields: row.fields }),
    // Written only from a validated registration, and built again by the compiler on every read.
    inject: row.inject as Injection[],
    // Written only from an import the engine read and the compiler accepted, and built again.
    ...(row.operations === null ||
    row.operationsId === null ||
    row.operationsImportedAt === null
      ? {}
      : {
          imported: {
            id: row.operationsId,
            at: row.operationsImportedAt.getTime(),
            operations: row.operations as ImportedOperation[],
          },
        }),
  };
  return {
    input,
    createdBy: row.createdBy,
    createdAt: row.createdAt.getTime(),
  };
}

export function customProviderStorage(db: Database): CustomProviderStore {
  async function rows(tx: Database, teamId: string) {
    return tx
      .select()
      .from(customProviders)
      .where(eq(customProviders.teamId, teamId))
      .orderBy(asc(customProviders.createdAt), asc(customProviders.name));
  }
  return {
    async list(teamId): Promise<ListedCustomProvider[]> {
      // The registrant has no foreign key, so their account may be gone and their name with it.
      const found = await db
        .select({ row: customProviders, registrantName: user.name })
        .from(customProviders)
        .leftJoin(user, eq(user.id, customProviders.createdBy))
        .where(eq(customProviders.teamId, teamId))
        .orderBy(asc(customProviders.createdAt), asc(customProviders.name));
      return found.map(({ row, registrantName }) => ({
        ...toStored(row),
        registrant: { id: row.createdBy, name: registrantName },
      }));
    },

    async register(teamId, given, decide) {
      return db.transaction(async (tx) => {
        // One registration of a team at a time, so the overlap check sees every earlier one.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`custom_providers:${teamId}`}, 0))`,
        );
        const existing = (await rows(tx, teamId)).map((row) =>
          customProvider(toStored(row).input),
        );
        const registration = decide(existing);
        if (registration.kind !== "registered") return registration;
        await tx.insert(customProviders).values({
          teamId,
          name: given.input.name,
          baseUrl: given.input.baseUrl,
          fields: given.input.fields ? [...given.input.fields] : null,
          inject: [...given.input.inject],
          createdBy: given.createdBy,
          createdAt: new Date(given.createdAt),
        });
        return registration;
      });
    },

    async setOperations(teamId, name, imported) {
      const updated = await db
        .update(customProviders)
        .set(
          imported === null
            ? {
                operations: null,
                operationsId: null,
                operationsImportedAt: null,
              }
            : {
                operations: [...imported.operations],
                operationsId: imported.id,
                operationsImportedAt: new Date(imported.at),
              },
        )
        .where(
          and(
            eq(customProviders.teamId, teamId),
            eq(customProviders.name, name),
          ),
        )
        .returning({ name: customProviders.name });
      return updated.length === 1;
    },

    async remove(teamId, name) {
      const removed = await db
        .delete(customProviders)
        .where(
          and(
            eq(customProviders.teamId, teamId),
            eq(customProviders.name, name),
          ),
        )
        .returning({ name: customProviders.name });
      return removed.length === 1;
    },
  };
}
