import type { TeamActivity } from "@duang-ai/api/management";
import { CallIdSchema } from "@duang-ai/engine/ids";
import { type MicroUsd, MicroUsdSchema } from "@duang-ai/engine/money";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  lte,
  sql,
} from "drizzle-orm";
import { Schema } from "effect";
import type { Database } from "../lib/database";
import { grantEvents } from "../teams/grants/schema";
import { teamKeyEvents } from "../teams/keys/schema";
import { apikey, user } from "../teams/schema";
import type { Attempt, AttemptEnd } from "./attempt";
import { Call } from "./call";
import {
  type CallSnapshot,
  EXECUTION_MS,
  type PendingTask,
  type Status,
  TASK_DEADLINE_MS,
} from "./call-snapshot";
import { CallConflict, type CallStore, type Created } from "./call-store";
import type { Caller, Callers } from "./caller";
import { IDEMPOTENCY_MS } from "./idempotency";
import { observedOf } from "./provider-observations";
import { callAttempts, calls } from "./schema";
import type { Settlement } from "./settlement";
import { type Credential, isBilledCredential } from "./target";

type CallRow = typeof calls.$inferSelect;
type AttemptRow = typeof callAttempts.$inferSelect;

// Decode branded boundary values before restoring; `Call.restore` enforces all remaining invariants.
function toCall(row: CallRow, attempts: readonly AttemptRow[]): Call {
  const snapshot: CallSnapshot = {
    id: Schema.decodeUnknownSync(CallIdSchema)(row.id),
    teamId: row.teamId,
    keyId: row.keyId,
    surface: row.surface as CallSnapshot["surface"],
    target: row.target as CallSnapshot["target"],
    metadata: row.metadata,
    ...(row.idempotencyKey === null || row.idempotencyFingerprint === null
      ? {}
      : {
          idempotency: {
            key: row.idempotencyKey,
            fingerprint: row.idempotencyFingerprint,
          },
        }),
    maxCost: Schema.decodeSync(MicroUsdSchema)(row.maxCost),
    receivedAt: row.receivedAt.getTime(),
    attempts: attempts
      .toSorted((a, b) => a.position - b.position)
      .map(
        (attempt): Attempt => ({
          provider: attempt.provider,
          ...(attempt.operation === null
            ? {}
            : { operation: attempt.operation }),
          credential: attempt.credential as Attempt["credential"],
          hold: Schema.decodeSync(MicroUsdSchema)(attempt.hold),
          ...(attempt.ignoredFilters === null
            ? {}
            : { ignoredFilters: attempt.ignoredFilters }),
          startedAt: attempt.startedAt.getTime(),
          ...(attempt.end === null ? {} : { end: attempt.end as AttemptEnd }),
          ...(attempt.settlement === null
            ? {}
            : { settlement: attempt.settlement as Settlement }),
        }),
      ),
    status: row.status as Status,
    ...(row.pendingTask === null
      ? {}
      : { pendingTask: row.pendingTask as PendingTask }),
    ...(row.finishedAt === null
      ? {}
      : { finishedAt: row.finishedAt.getTime() }),
    revision: row.revision,
  };
  return Call.restore(snapshot);
}

function toRow(call: Call) {
  const snapshot = call.snapshot();
  return {
    id: snapshot.id,
    teamId: snapshot.teamId,
    keyId: snapshot.keyId,
    surface: snapshot.surface,
    target: snapshot.target,
    metadata: { ...snapshot.metadata },
    idempotencyKey: snapshot.idempotency?.key ?? null,
    idempotencyFingerprint: snapshot.idempotency?.fingerprint ?? null,
    maxCost: snapshot.maxCost,
    receivedAt: new Date(snapshot.receivedAt),
    finishedAt:
      snapshot.finishedAt === undefined ? null : new Date(snapshot.finishedAt),
    status: snapshot.status,
    statusKind: snapshot.status.kind,
    pendingTask: snapshot.pendingTask ?? null,
    revision: snapshot.revision,
  };
}

function attemptRows(call: Call) {
  return call.attempts.map((attempt, position) => ({
    callId: call.id,
    position,
    provider: attempt.provider,
    operation: attempt.operation ?? null,
    credential: attempt.credential,
    hold: attempt.hold,
    ignoredFilters: attempt.ignoredFilters ? [...attempt.ignoredFilters] : null,
    startedAt: new Date(attempt.startedAt),
    end: attempt.end ?? null,
    settlement: attempt.settlement ?? null,
  }));
}

async function writeAttempts(tx: Database, call: Call): Promise<void> {
  const rows = attemptRows(call);
  if (rows.length === 0) return;
  await tx
    .insert(callAttempts)
    .values(rows)
    .onConflictDoUpdate({
      target: [callAttempts.callId, callAttempts.position],
      set: {
        end: sql`excluded.end`,
        settlement: sql`excluded.settlement`,
      },
    });
}

export function callStorage(db: Database): CallStore<Database> {
  async function attemptsOf(tx: Database, id: string) {
    return tx
      .select()
      .from(callAttempts)
      .where(eq(callAttempts.callId, id))
      .orderBy(asc(callAttempts.position));
  }

  return {
    async create(call): Promise<Created> {
      return db.transaction(async (tx) => {
        const { idempotency } = call.snapshot();
        if (idempotency !== undefined) {
          // A key whose window has passed is let go, so that this call can take it. The earlier
          // call stays, without the key.
          await tx
            .update(calls)
            .set({ idempotencyKey: null, idempotencyFingerprint: null })
            .where(
              and(
                eq(calls.teamId, call.teamId),
                eq(calls.idempotencyKey, idempotency.key),
                lte(
                  calls.receivedAt,
                  new Date(call.receivedAt - IDEMPOTENCY_MS),
                ),
              ),
            );
        }
        const inserted = await tx
          .insert(calls)
          .values(toRow(call))
          .onConflictDoNothing()
          .returning({ id: calls.id });
        if (inserted.length === 1) {
          await writeAttempts(tx, call);
          return { kind: "created" };
        }
        if (idempotency === undefined)
          throw new Error("A call with a new id was not stored");
        const [row] = await tx
          .select()
          .from(calls)
          .where(
            and(
              eq(calls.teamId, call.teamId),
              eq(calls.idempotencyKey, idempotency.key),
              isNotNull(calls.idempotencyKey),
            ),
          );
        if (row === undefined)
          throw new Error("A call that holds the key vanished");
        return {
          kind: "existing",
          call: toCall(row, await attemptsOf(tx, row.id)),
        };
      });
    },

    async list(teamId, { limit, after, filter }) {
      const rows = await db
        .select()
        .from(calls)
        .where(
          and(
            eq(calls.teamId, teamId),
            filter?.state === undefined
              ? undefined
              : eq(calls.statusKind, filter.state),
            filter?.capability === undefined
              ? undefined
              : sql`${calls.target}->>'capability' = ${filter.capability}`,
            filter?.provider === undefined
              ? undefined
              : sql`(${calls.target}->>'provider' = ${filter.provider} or exists (select 1 from ${callAttempts} where ${callAttempts.callId} = ${calls.id} and ${callAttempts.provider} = ${filter.provider}))`,
            after === undefined
              ? undefined
              : sql`(${calls.receivedAt}, ${calls.id}) < (${new Date(after.receivedAt).toISOString()}::timestamptz, ${after.id})`,
          ),
        )
        .orderBy(desc(calls.receivedAt), desc(calls.id))
        .limit(limit);
      if (rows.length === 0) return [];
      const attempts = await db
        .select()
        .from(callAttempts)
        .where(
          inArray(
            callAttempts.callId,
            rows.map((row) => row.id),
          ),
        );
      return rows.map((row) =>
        toCall(
          row,
          attempts.filter((attempt) => attempt.callId === row.id),
        ),
      );
    },

    async load(teamId, id) {
      const [row] = await db
        .select()
        .from(calls)
        .where(and(eq(calls.id, id), eq(calls.teamId, teamId)));
      return row && toCall(row, await attemptsOf(db, row.id));
    },

    async save(call, previous, options) {
      const afterCommit: (() => void | Promise<void>)[] = [];
      await db.transaction(async (tx) => {
        const { id: _id, teamId: _team, ...changes } = toRow(call);
        const updated = await tx
          .update(calls)
          .set(changes)
          .where(
            and(
              eq(calls.id, call.id),
              eq(calls.teamId, call.teamId),
              eq(calls.revision, previous.revision),
            ),
          )
          .returning({ id: calls.id });
        if (updated.length === 0 || call.revision <= previous.revision)
          throw new CallConflict();
        await writeAttempts(tx, call);
        if (options?.inTransaction !== undefined) {
          await options.inTransaction(tx, (fn) => {
            afterCommit.push(fn);
          });
        }
      });
      for (const fn of afterCommit) await fn();
    },
  };
}

const EXPIRE_PENDING_BATCH = 100;
const MAX_EXPIRE_PENDING_PER_RUN = 1_000;

export interface ExpiredPendingSettlement {
  readonly teamId: string;
  readonly callId: string;
  readonly attempt: number;
  readonly held: MicroUsd;
  readonly charged: MicroUsd;
}

/**
 * Expires abandoned `pending` calls whose `deadline` has elapsed, clearing `pending_task` and
 * settling any managed (`duang`) hold inside the same database transaction via `onSettle`.
 */
export async function expirePendingCalls(
  db: Database,
  options: {
    readonly now?: () => number;
    readonly limit?: number;
    readonly onSettle?: (
      given: ExpiredPendingSettlement,
      tx: Database,
    ) => Promise<void>;
  } = {},
): Promise<{ readonly expired: number }> {
  const now = (options.now ?? Date.now)();
  const maxPerRun = Math.max(
    1,
    Math.min(
      options.limit ?? MAX_EXPIRE_PENDING_PER_RUN,
      MAX_EXPIRE_PENDING_PER_RUN,
    ),
  );
  const store = callStorage(db);
  let cursor: { readonly receivedAt: Date; readonly id: string } | undefined;
  let expiredCount = 0;

  while (expiredCount < maxPerRun) {
    // Every pending deadline is `accepted_at + TASK_DEADLINE_MS >= received_at + TASK_DEADLINE_MS`,
    // so `calls_status_kind_idx (status_kind, received_at)` skips unexpired pending rows directly.
    const cutoff = new Date(now - TASK_DEADLINE_MS);
    const fetchLimit = Math.min(EXPIRE_PENDING_BATCH, maxPerRun - expiredCount);
    const cursorFilter =
      cursor === undefined
        ? undefined
        : sql`(${calls.receivedAt} > ${cursor.receivedAt} OR (${calls.receivedAt} = ${cursor.receivedAt} AND ${calls.id} > ${cursor.id}))`;
    const batch = await db
      .select()
      .from(calls)
      .where(
        and(
          eq(calls.statusKind, "pending"),
          lte(calls.receivedAt, cutoff),
          ...(cursorFilter === undefined ? [] : [cursorFilter]),
        ),
      )
      .orderBy(asc(calls.receivedAt), asc(calls.id))
      .limit(fetchLimit);
    if (batch.length === 0) break;
    const lastRow = batch.at(-1);
    if (lastRow !== undefined) {
      cursor = { receivedAt: lastRow.receivedAt, id: lastRow.id };
    }

    const attempts = await db
      .select()
      .from(callAttempts)
      .where(
        inArray(
          callAttempts.callId,
          batch.map((row) => row.id),
        ),
      )
      .orderBy(asc(callAttempts.callId), asc(callAttempts.position));
    const byCall = Map.groupBy(attempts, (row) => row.callId);

    for (const row of batch) {
      const call = toCall(row, byCall.get(row.id) ?? []);
      if (call.status.kind !== "pending" || now < call.status.deadline)
        continue;
      const expired = call.expire(now);
      const last = expired.attempts.at(-1);
      const settlement = last?.settlement;
      const inTransaction =
        options.onSettle !== undefined &&
        last !== undefined &&
        isBilledCredential(last.credential) &&
        settlement?.kind === "settled"
          ? (tx: Database) =>
              options.onSettle?.(
                {
                  teamId: expired.teamId,
                  callId: expired.id,
                  attempt: expired.attempts.length - 1,
                  held: last.hold,
                  charged: settlement.teamCharge,
                },
                tx,
              ) ?? Promise.resolve()
          : undefined;
      try {
        await store.save(
          expired,
          call,
          inTransaction === undefined ? undefined : { inTransaction },
        );
        expiredCount += 1;
      } catch (error) {
        if (error instanceof CallConflict) continue;
        throw error;
      }
    }

    if (batch.length < fetchLimit) break;
  }

  return { expired: expiredCount };
}

/**
 * Recovers orphaned holds left behind by crashed processes or failed settlement rollbacks:
 * 1. Overdue `running` calls (`status_kind = 'running'` past `EXECUTION_MS`) are abandoned as
 *    `outcome_unknown` and their open holds are settled to zero charge in the same transaction.
 * 2. Finished calls carrying an `unknown` attempt with `settlement = { kind: "unresolved" }`
 *    (from `endedIfOverdue`, settlement rollbacks, or pre-fix legacy rows) are transitioned to
 *    `settled` at zero charge in the same transaction.
 */
export async function settleOrphanedCalls(
  db: Database,
  options: {
    readonly now?: () => number;
    readonly limit?: number;
    readonly onSettle?: (
      given: ExpiredPendingSettlement,
      tx: Database,
    ) => Promise<void>;
  } = {},
): Promise<{ readonly settled: number }> {
  const now = (options.now ?? Date.now)();
  const maxPerRun = Math.max(
    1,
    Math.min(
      options.limit ?? MAX_EXPIRE_PENDING_PER_RUN,
      MAX_EXPIRE_PENDING_PER_RUN,
    ),
  );
  const store = callStorage(db);
  let settledCount = 0;

  // 1. Overdue `running` calls whose worker died before persisting a terminal state.
  let cursor: { readonly receivedAt: Date; readonly id: string } | undefined;
  while (settledCount < maxPerRun) {
    const cutoff = new Date(now - EXECUTION_MS);
    const fetchLimit = Math.min(EXPIRE_PENDING_BATCH, maxPerRun - settledCount);
    const cursorFilter =
      cursor === undefined
        ? undefined
        : sql`(${calls.receivedAt} > ${cursor.receivedAt} OR (${calls.receivedAt} = ${cursor.receivedAt} AND ${calls.id} > ${cursor.id}))`;
    const batch = await db
      .select()
      .from(calls)
      .where(
        and(
          eq(calls.statusKind, "running"),
          lte(calls.receivedAt, cutoff),
          ...(cursorFilter === undefined ? [] : [cursorFilter]),
        ),
      )
      .orderBy(asc(calls.receivedAt), asc(calls.id))
      .limit(fetchLimit);
    if (batch.length === 0) break;
    const lastRow = batch.at(-1);
    if (lastRow !== undefined) {
      cursor = { receivedAt: lastRow.receivedAt, id: lastRow.id };
    }

    const attempts = await db
      .select()
      .from(callAttempts)
      .where(
        inArray(
          callAttempts.callId,
          batch.map((row) => row.id),
        ),
      )
      .orderBy(asc(callAttempts.callId), asc(callAttempts.position));
    const byCall = Map.groupBy(attempts, (row) => row.callId);

    for (const row of batch) {
      const call = toCall(row, byCall.get(row.id) ?? []);
      if (!call.overdue(now)) continue;
      const abandoned = call.abandon(now);
      const last = abandoned.attempts.at(-1);
      const settlement = last?.settlement;
      const inTransaction =
        options.onSettle !== undefined &&
        last !== undefined &&
        isBilledCredential(last.credential) &&
        settlement?.kind === "settled"
          ? (tx: Database) =>
              options.onSettle?.(
                {
                  teamId: abandoned.teamId,
                  callId: abandoned.id,
                  attempt: abandoned.attempts.length - 1,
                  held: last.hold,
                  charged: settlement.teamCharge,
                },
                tx,
              ) ?? Promise.resolve()
          : undefined;
      try {
        await store.save(
          abandoned,
          call,
          inTransaction === undefined ? undefined : { inTransaction },
        );
        settledCount += 1;
      } catch (error) {
        if (error instanceof CallConflict) continue;
        throw error;
      }
    }

    if (batch.length < fetchLimit) break;
  }

  // 2. Calls carrying any `unknown` attempt still marked `unresolved` (legacy rows, read-swept
  //    crashes via `endedIfOverdue`, or rolled-back abandonment settlements).
  const seenUnresolved = new Set<string>();
  while (settledCount < maxPerRun) {
    const fetchLimit = Math.min(EXPIRE_PENDING_BATCH, maxPerRun - settledCount);
    const unresolvedRows = await db
      .selectDistinct({ callId: callAttempts.callId })
      .from(callAttempts)
      .where(sql`${callAttempts.settlement}->>'kind' = 'unresolved'`)
      .orderBy(asc(callAttempts.callId))
      .limit(fetchLimit);
    const ids = unresolvedRows
      .map((row) => row.callId)
      .filter((id) => !seenUnresolved.has(id));
    if (ids.length === 0) break;
    for (const id of ids) seenUnresolved.add(id);

    const callRows = await db
      .select()
      .from(calls)
      .where(inArray(calls.id, ids))
      .orderBy(asc(calls.id));
    if (callRows.length === 0) break;
    const attempts = await db
      .select()
      .from(callAttempts)
      .where(inArray(callAttempts.callId, ids))
      .orderBy(asc(callAttempts.callId), asc(callAttempts.position));
    const byCall = Map.groupBy(attempts, (row) => row.callId);

    for (const row of callRows) {
      const call = toCall(row, byCall.get(row.id) ?? []);
      const { call: resolved, resolvedIndices } = call.resolveUnknownHolds();
      if (resolvedIndices.length === 0) continue;
      const toSettle = resolvedIndices.flatMap((index) => {
        const attempt = resolved.attempts[index];
        if (
          attempt === undefined ||
          !isBilledCredential(attempt.credential) ||
          attempt.settlement?.kind !== "settled"
        ) {
          return [];
        }
        return [
          {
            teamId: resolved.teamId,
            callId: resolved.id,
            attempt: index,
            held: attempt.hold,
            charged: attempt.settlement.teamCharge,
          },
        ];
      });
      const inTransaction =
        options.onSettle !== undefined && toSettle.length > 0
          ? async (tx: Database) => {
              for (const item of toSettle) {
                await options.onSettle?.(item, tx);
              }
            }
          : undefined;
      try {
        await store.save(
          resolved,
          call,
          inTransaction === undefined ? undefined : { inTransaction },
        );
        settledCount += 1;
      } catch (error) {
        if (error instanceof CallConflict) continue;
        throw error;
      }
    }

    if (unresolvedRows.length < fetchLimit) break;
  }

  return { settled: settledCount };
}

const GRANT = "grant:";

/**
 * The keys of the team that exist, and else what its history of keys remembers of them; and the
 * approvals of the team, which are remembered after they end, with whose they were.
 */
/**
 * What the attempts of a provider that started since a time, and have ended, said of it, the latest
 * first: what discovery tells a provider's health from. Every team's attempts count, and only the
 * attempt is read, never the call or the team it was for.
 */
export function providerObservations(db: Database) {
  return async (provider: string, since: number, limit: number) => {
    const rows = await db
      .select({
        operation: callAttempts.operation,
        credential: callAttempts.credential,
        end: callAttempts.end,
      })
      .from(callAttempts)
      .where(
        and(
          eq(callAttempts.provider, provider),
          gte(callAttempts.startedAt, new Date(since)),
          isNotNull(callAttempts.end),
        ),
      )
      .orderBy(desc(callAttempts.startedAt))
      .limit(limit);
    return rows.flatMap((row) => {
      const observed = observedOf({
        operation: row.operation,
        credential: row.credential as Credential,
        end: row.end as AttemptEnd,
      });
      return observed === undefined ? [] : [observed];
    });
  };
}

export function callersOf(db: Database): Callers {
  return {
    async of(teamId, ids) {
      const found = new Map<string, Caller>();
      const keyIds = ids.filter((id) => !id.startsWith(GRANT));
      const grantIds = ids
        .filter((id) => id.startsWith(GRANT))
        .map((id) => id.slice(GRANT.length));

      if (keyIds.length > 0) {
        const existing = await db
          .select({ id: apikey.id, name: apikey.name })
          .from(apikey)
          .where(
            and(eq(apikey.referenceId, teamId), inArray(apikey.id, keyIds)),
          );
        for (const key of existing)
          found.set(key.id, {
            kind: "key",
            id: key.id,
            name: key.name,
            revoked: false,
          });
        const gone = keyIds.filter((id) => !found.has(id));
        // The last event of a key is the one that names it most lately.
        const remembered =
          gone.length === 0
            ? []
            : await db
                .select({
                  id: teamKeyEvents.keyId,
                  name: teamKeyEvents.keyName,
                })
                .from(teamKeyEvents)
                .where(
                  and(
                    eq(teamKeyEvents.teamId, teamId),
                    inArray(teamKeyEvents.keyId, gone),
                  ),
                )
                .orderBy(asc(teamKeyEvents.id));
        const names = new Map(
          remembered.map((event) => [event.id, event.name]),
        );
        for (const id of gone)
          found.set(id, {
            kind: "key",
            id,
            name: names.get(id) || null,
            revoked: true,
          });
      }

      if (grantIds.length > 0) {
        const events = await db
          .select({
            grantId: grantEvents.grantId,
            clientName: grantEvents.clientName,
            action: grantEvents.action,
            person: user.name,
          })
          .from(grantEvents)
          .leftJoin(user, eq(user.id, grantEvents.userId))
          .where(
            and(
              eq(grantEvents.teamId, teamId),
              inArray(grantEvents.grantId, grantIds),
            ),
          )
          .orderBy(asc(grantEvents.id));
        for (const grantId of grantIds) {
          const own = events.filter((event) => event.grantId === grantId);
          const first = own[0];
          found.set(`${GRANT}${grantId}`, {
            kind: "grant",
            id: grantId,
            client: first?.clientName ?? "An MCP client",
            person: first?.person ?? null,
            ended: own.some((event) => event.action !== "approved"),
          });
        }
      }
      return found;
    },
  };
}

export async function teamActivity(
  db: Database,
  teamId: string,
  at: number,
  nameOf: (provider: string, operation: string) => string | undefined,
): Promise<TeamActivity> {
  // Requests matching the same operation may have different resource IDs in their URLs.
  const provider = sql<string | null>`${calls.target}->>'provider'`;
  const capability = sql<string | null>`${calls.target}->>'capability'`;
  const operation = sql<string>`coalesce(${capability}, ${calls.target}->>'operation', concat_ws(' ', ${calls.target}->>'method', ${calls.target}->>'url'))`;
  // Mirror Call.charged: sum settled team charges, never holds or supplier costs.
  // Reduce attempts per call before counting so retries cannot inflate call counts.
  const charge = sql`(select sum((${callAttempts.settlement}->>'teamCharge')::numeric)
    from ${callAttempts} where ${callAttempts.callId} = ${calls.id}
    and ${callAttempts.settlement}->>'kind' = 'settled')`;
  const last = sql`max(${calls.receivedAt})`;
  const rows = await db
    .select({
      provider,
      capability,
      operation,
      count: sql<number>`count(*)`.mapWith(Number),
      failed:
        sql<number>`count(*) filter (where ${calls.statusKind} = 'failed')`.mapWith(
          Number,
        ),
      total: sql<number>`sum(count(*)) over ()`.mapWith(Number),
      succeeded:
        sql<number>`sum(count(*) filter (where ${calls.statusKind} = 'succeeded')) over ()`.mapWith(
          Number,
        ),
      charged_usd: sql<string>`trim_scale(coalesce(sum(${charge}), 0) * 0.000001)::text`,
      last_at: sql<string>`max(${calls.receivedAt})`.mapWith(calls.receivedAt),
    })
    .from(calls)
    .where(
      and(
        eq(calls.teamId, teamId),
        gt(calls.receivedAt, new Date(at - 7 * 86_400_000)),
        lte(calls.receivedAt, new Date(at)),
      ),
    )
    .groupBy(provider, capability, operation)
    .orderBy(desc(last), desc(sql`max(${calls.id})`))
    .limit(6);
  return {
    total: rows[0]?.total ?? 0,
    succeeded: rows[0]?.succeeded ?? 0,
    operations: rows.map(
      ({ total: _total, succeeded: _succeeded, last_at, ...item }) => ({
        ...item,
        name: item.provider
          ? (nameOf(item.provider, item.operation) ?? null)
          : null,
        last_at: last_at.toISOString(),
      }),
    ),
  };
}
