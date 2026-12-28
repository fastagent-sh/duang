import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useState } from "react";
import { ConnectDialog } from "../connections/connect-dialog";
import {
  useConnectableProviders,
  useConnections,
} from "../connections/connections-queries";
import { useConsoleOptions } from "../console-options";
import { useM } from "../i18n";
import { safeActionUrl } from "../lib/action-url";
import { Link } from "../shell/routing";
import { sourcePath } from "../sources/source-item";
import { useSources } from "../sources/sources-queries";
import type { Team } from "../teams/teams-queries";
import type { CallResult } from "./calls-queries";

type ActionCallResult = Extract<CallResult, { state: "needs_user_action" }>;
type ConnectAction = Extract<
  ActionCallResult["user_action"],
  { kind: "connect_account" }
>;

function connectCause(
  action: ConnectAction,
  title: string,
  teamName: string,
  account: string | undefined,
  t: ReturnType<typeof useM>,
): string {
  const named = account ?? title;
  switch (action.reason) {
    case "credential_refused":
      return account !== undefined
        ? t.calls_action_cause_refused_named({ title, account })
        : t.calls_action_cause_refused({ title });
    case "authorization_revoked":
      return account !== undefined
        ? t.calls_action_cause_revoked_named({ title, account })
        : t.calls_action_cause_revoked({ title });
    case "missing_scopes":
      return t.calls_action_cause_scopes({ name: named });
    case "expired":
      return t.calls_action_cause_expired({ name: named });
    case "deleted":
      return t.calls_action_cause_deleted({ title });
    default:
      return t.calls_action_cause_missing({ title, teamName });
  }
}

/**
 * Focused resolution card for a call stopped on user action: explains the block, what the action
 * unlocks, that the ended call must be re-run, and lets a member resolve it inline.
 */
export function CallActionDetail({
  team,
  call,
}: {
  team: Team;
  call: ActionCallResult;
}) {
  const t = useM();
  const { billingPath } = useConsoleOptions();
  const action = call.user_action;
  const { connections } = useConnections(team.id);
  const { providers } = useConnectableProviders(team.id);
  const { sources } = useSources(team.id);
  const [connecting, setConnecting] = useState(false);

  if (action.kind === "top_up") {
    const internalBilling = billingPath?.(team.id);
    const url = safeActionUrl(action.url);
    return (
      <section className="grid gap-3 rounded-lg border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{t.calls_action_item_balance()}</span>
          <StatusBadge tone="warning">
            {t.calls_action_badge_balance()}
          </StatusBadge>
        </div>
        <div className="grid gap-1 text-sm">
          <p className="font-medium">
            {t.calls_action_cause_balance({ teamName: team.name })}
          </p>
          <p className="text-muted-foreground">
            {t.calls_action_guidance_balance({ teamName: team.name })}
          </p>
        </div>
        {internalBilling !== undefined ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link
              className={buttonVariants({ size: "sm" })}
              to={internalBilling}
            >
              {t.calls_action_top_up_btn()}
            </Link>
          </div>
        ) : (
          url !== undefined && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a className={buttonVariants({ size: "sm" })} href={url}>
                {t.calls_action_top_up_btn()}
              </a>
            </div>
          )
        )}
      </section>
    );
  }

  const source = sources?.find((one) => one.name === action.provider);
  const connectable = providers?.find((one) => one.name === action.provider);
  const title = source?.title ?? connectable?.title ?? action.provider;
  const logo = source?.logo ?? connectable?.logo;

  const providerConnections = (connections ?? []).filter(
    (one) => one.provider === action.provider,
  );
  const targetConnection =
    action.connection !== undefined
      ? providerConnections.find((one) => one.id === action.connection)
      : undefined;
  const hasActive = providerConnections.some(
    (one) => one.state.kind === "active",
  );
  const resolved =
    connections !== undefined &&
    (action.connection !== undefined
      ? targetConnection !== undefined
        ? targetConnection.state.kind === "active"
        : hasActive
      : hasActive);

  const brokenSingle =
    providerConnections.length === 1 &&
    providerConnections[0]?.state.kind === "needs_authorization"
      ? providerConnections[0]
      : undefined;
  const repairingConnection =
    targetConnection?.state.kind === "needs_authorization"
      ? targetConnection
      : brokenSingle;

  const accountName = targetConnection?.name ?? repairingConnection?.name;
  const accountLabel =
    targetConnection?.account?.label ?? repairingConnection?.account?.label;
  const accountMeta = [
    accountName !== undefined &&
    accountName !== title &&
    accountName !== action.provider
      ? accountName
      : undefined,
    accountLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  const isOAuth = connectable?.kind === "oauth";
  const guidance = resolved
    ? t.calls_action_guidance_resolved({ title })
    : repairingConnection !== undefined
      ? isOAuth
        ? t.calls_action_guidance_reconnect_oauth({
            title,
            account: repairingConnection.name,
            teamName: team.name,
          })
        : t.calls_action_guidance_reconnect_key({
            title,
            account: repairingConnection.name,
            teamName: team.name,
          })
      : isOAuth
        ? t.calls_action_guidance_connect_oauth({
            title,
            teamName: team.name,
          })
        : t.calls_action_guidance_connect_key({
            title,
            teamName: team.name,
          });

  return (
    <section className="grid gap-3 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <EntityMark name={title} image={logo} size="sm" />
          <span className="truncate font-medium">{title}</span>
          {accountMeta !== "" && (
            <span className="truncate text-sm text-muted-foreground">
              · {accountMeta}
            </span>
          )}
        </div>
        {resolved ? (
          <StatusBadge tone="success">
            {t.calls_action_badge_resolved()}
          </StatusBadge>
        ) : repairingConnection !== undefined ? (
          <StatusBadge tone="danger">
            {t.calls_action_badge_stopped()}
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning">
            {t.calls_action_badge_account()}
          </StatusBadge>
        )}
      </div>

      <div className="grid gap-1 text-sm">
        <p className="font-medium">
          {connectCause(action, title, team.name, accountName, t)}
        </p>
        <p className="text-muted-foreground">{guidance}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {!resolved && connectable !== undefined && (
          <Button size="sm" onClick={() => setConnecting(true)}>
            {repairingConnection !== undefined
              ? t.calls_action_reconnect_btn({ title })
              : t.calls_action_connect_btn({ title })}
          </Button>
        )}
        <Link
          className={buttonVariants({ variant: "outline", size: "sm" })}
          to={sourcePath(team.id, action.provider)}
        >
          {t.calls_action_manage_provider({ title })}
        </Link>
      </div>

      {connecting && connectable !== undefined && (
        <ConnectDialog
          team={team}
          provider={connectable}
          {...(repairingConnection === undefined
            ? {}
            : {
                repairing: {
                  id: repairingConnection.id,
                  name: repairingConnection.name,
                },
              })}
          onClose={() => setConnecting(false)}
        />
      )}
    </section>
  );
}
