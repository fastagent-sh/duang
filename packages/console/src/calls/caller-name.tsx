import type { CallCaller } from "@duang-ai/api/management";
import { useM } from "../i18n";

/**
 * Who made a call: the name of the key, or the MCP client with the member who approved it. One
 * that has ended is still named, and said to have ended.
 */
export function CallerName({ caller }: { caller: CallCaller }) {
  const t = useM();
  if (caller.kind === "key") {
    return (
      <>
        {caller.name ??
          t.calls_caller_key_fallback({ prefix: caller.id.slice(0, 8) })}
        {caller.revoked && (
          <span className="text-muted-foreground">
            {" "}
            {t.calls_caller_revoked()}
          </span>
        )}
      </>
    );
  }
  return (
    <>
      {caller.client} · MCP
      {caller.person !== null && ` · ${caller.person}`}
      {caller.ended && (
        <span className="text-muted-foreground"> {t.calls_caller_ended()}</span>
      )}
    </>
  );
}
