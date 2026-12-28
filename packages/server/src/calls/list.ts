import { isCallId } from "@duang-ai/engine/ids";
import { openCursor, sealCursor } from "../lib/cursor";
import type { CallListFilter, CallPosition, CallStore } from "./call-store";
import { type CallSummary, summaryOf } from "./summary";

export interface ListServices {
  readonly calls: CallStore;
  /** Signs the cursors this deployment gives out, and opens only those. */
  readonly cursorKey: CryptoKey;
}

export type Listed =
  | {
      readonly kind: "listed";
      readonly calls: CallSummary[];
      /** The cursor of the page after this one; `null` when this was the last. */
      readonly next: string | null;
    }
  /** The cursor is not one this team was given, or was changed. */
  | { readonly kind: "invalid_cursor" };

const purpose = (teamId: string, filter?: CallListFilter) =>
  filter === undefined ||
  (filter.state === undefined &&
    filter.capability === undefined &&
    filter.provider === undefined)
    ? ["call_list", teamId]
    : [
        "call_list",
        teamId,
        filter.state ?? "",
        filter.capability ?? "",
        filter.provider ?? "",
      ];

/** One page of the team's calls, newest first. */
export async function listCalls(
  services: ListServices,
  teamId: string,
  page: {
    readonly limit: number;
    readonly cursor?: string;
    readonly filter?: CallListFilter;
  },
  at: number,
): Promise<Listed> {
  const scope = purpose(teamId, page.filter);
  let after: CallPosition | undefined;
  if (page.cursor !== undefined) {
    const opened = await openCursor(services.cursorKey, page.cursor, scope);
    const { receivedAt, id } = opened.kind === "valid" ? opened.set : {};
    if (typeof receivedAt !== "number" || !isCallId(id))
      return { kind: "invalid_cursor" };
    after = { receivedAt, id };
  }
  // One more than the page, to know whether there is a page after it.
  const found = await services.calls.list(teamId, {
    limit: page.limit + 1,
    ...(after === undefined ? {} : { after }),
    ...(page.filter === undefined ? {} : { filter: page.filter }),
  });
  const shown = found.slice(0, page.limit);
  const last = shown.at(-1);
  const more = found.length > page.limit && last !== undefined;
  return {
    kind: "listed",
    calls: shown.map((call) => summaryOf(call, at)),
    next: more
      ? await sealCursor(services.cursorKey, scope, {
          receivedAt: last.receivedAt,
          id: last.id,
        })
      : null,
  };
}
