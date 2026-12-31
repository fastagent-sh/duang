import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { Check, Copy } from "lucide-react";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { formatMoment } from "../lib/dates";
import { CodeBlock } from "../shell/code-block";
import { CopyIconButton } from "../shell/copy-icon-button";
import { Facts } from "../shell/facts";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useParams } from "../shell/routing";
import { Section } from "../shell/section";
import { useCopy } from "../shell/use-copy";
import {
  useCapabilities,
  useSource,
  useSources,
} from "../sources/sources-queries";
import { useTeam } from "../teams/team-layout";
import { CallActionDetail } from "./action-detail";
import { describeCall, resolveProviderName } from "./call-display";
import { cost, servedBy, took } from "./call-facts";
import { CallStatus } from "./call-status";
import { attemptStateMessage } from "./call-words";
import { CallerName } from "./caller-name";
import { type CallDetail, type CallResult, useCall } from "./calls-queries";

const mono = (text: string) => <span className="font-mono">{text}</span>;

/** What went wrong is the part of the answer that says so, marked there: it is data, not a fault of the page. */
function Failure({ raw }: { raw: CallDetail }) {
  const t = useM();
  return (
    <Section title={t.calls_detail_response()}>
      <CodeBlock
        value={raw}
        marked="error"
        label={t.calls_detail_whole_response()}
        copyLabel={t.calls_detail_copy_response()}
      />
    </Section>
  );
}

function Outcome({ call, raw }: { call: CallResult; raw: CallDetail }) {
  const t = useM();
  switch (call.state) {
    case "succeeded": {
      if ("result_expired" in call)
        return (
          <p className="text-sm text-muted-foreground">
            {t.calls_detail_result_expired()}
          </p>
        );
      return (
        <Section title={t.calls_detail_result()}>
          {"data" in call && (
            <CodeBlock
              value={call.data}
              label={t.calls_detail_provider_returned()}
              copyLabel={t.calls_detail_copy_result()}
            />
          )}
          {"output" in call && (
            <CodeBlock
              value={call.output}
              label={t.calls_detail_result()}
              copyLabel={t.calls_detail_copy_result()}
            />
          )}
          {"download" in call && call.download !== undefined && (
            <p className="text-sm">
              <a
                className="text-brand-text underline underline-offset-2"
                href={call.download.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.calls_detail_download()}
              </a>{" "}
              <span className="text-muted-foreground">
                {t.calls_detail_download_expires({
                  expiresAt: formatMoment(call.download.expires_at),
                })}
              </span>
            </p>
          )}
        </Section>
      );
    }
    case "no_result":
      return (
        <p className="text-sm text-muted-foreground">
          {t.calls_detail_no_result()}
        </p>
      );
    case "failed":
      return <Failure raw={raw} />;
    default:
      return null;
  }
}

/** One of the team's calls: what it was, what became of it, and what is known of it. The address names it. */
export function CallPage() {
  const team = useTeam();
  const t = useM();
  const { renderCallBilling } = useConsoleOptions();
  const locale = useLocale((state) => state.locale);
  const { callId } = useParams();
  const { call, caller, raw, times, problem, refresh } = useCall(
    team.id,
    callId ?? "",
  );
  const { sources } = useSources(team.id);
  const { capabilities } = useCapabilities(team.id);
  const providerName = call === undefined ? null : resolveProviderName(call);
  const isKnownProvider =
    providerName !== null &&
    sources?.some((one) => one.name === providerName) === true;
  const { source: sourceDetail } = useSource(team.id, providerName ?? "", {
    enabled:
      call !== undefined &&
      "operation" in call &&
      call.operation !== undefined &&
      isKnownProvider,
  });
  const jsonText = raw === undefined ? "" : JSON.stringify(raw, null, 2);
  const { copied: copiedJson, copy: copyJson } = useCopy(jsonText);
  const metadata = Object.entries(call?.metadata ?? {});
  const served = call === undefined ? null : servedBy(call);
  const lasted = times === undefined ? null : took(times);

  if (problem === "missing")
    return (
      <Page>
        <PageHeader title={t.calls_detail_title()} />
        <p className="text-sm text-muted-foreground">
          {t.calls_detail_missing()}
        </p>
        <div>
          <Link
            className={buttonVariants({ variant: "outline" })}
            to={`/teams/${team.id}/activity`}
          >
            {t.calls_detail_back()}
          </Link>
        </div>
      </Page>
    );
  if (problem !== null)
    return (
      <Page>
        <PageHeader title={t.calls_detail_title()} />
        <LoadFailure onRetry={refresh}>
          {problem === "unreachable"
            ? t.common_server_unreachable()
            : t.calls_detail_load_failed()}
        </LoadFailure>
      </Page>
    );
  if (
    call === undefined ||
    caller === undefined ||
    raw === undefined ||
    times === undefined
  )
    return (
      <Page>
        <PageHeader title={t.calls_detail_title()} />
        <Loading />
      </Page>
    );

  const display = describeCall(call, locale, {
    sources,
    capabilities,
    sourceDetails:
      providerName !== null && sourceDetail !== undefined
        ? new Map([[providerName, sourceDetail]])
        : undefined,
  });

  return (
    <Page>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3 wrap-anywhere">
            {display.providerTitle !== "" && (
              <EntityMark
                name={display.providerTitle}
                image={display.providerLogo}
                size="sm"
              />
            )}
            <span>{display.title}</span>
          </span>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere font-mono text-xs">
            {display.subtitle !== "" && <span>{display.subtitle}</span>}
            {display.subtitle !== "" && <span aria-hidden="true">·</span>}
            <span className="inline-flex items-center gap-1">
              {call.call_id}
              <CopyIconButton
                value={call.call_id}
                label={t.calls_detail_copy_id()}
              />
            </span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {call.state === "pending" && (
              <Button variant="outline" onClick={refresh}>
                {t.calls_detail_check_again()}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={copyJson}>
              {copiedJson === "yes" ? <Check /> : <Copy />}
              {copiedJson === "yes"
                ? t.common_copied()
                : t.calls_detail_copy_json()}
            </Button>
          </div>
        }
      />

      {call.state === "needs_user_action" && (
        <CallActionDetail team={team} call={call} />
      )}

      <Facts
        facts={[
          [
            t.common_status(),
            <CallStatus
              key="status"
              call={call}
              causeShownElsewhere
              teamId={team.id}
            />,
          ],
          [
            t.calls_detail_called_by(),
            <CallerName key="caller" caller={caller} />,
          ],
          [t.calls_col_when(), formatMoment(times.created_at)],
          ...(lasted === null ? [] : [[t.calls_col_took(), lasted] as const]),
          [t.calls_col_cost(), cost(call)],
          ...(served === null
            ? []
            : [[t.calls_detail_served_by(), served] as const]),
        ]}
      />

      {renderCallBilling?.({ team, call })}

      <Outcome call={call} raw={raw} />

      {call.attempts !== undefined && call.attempts.length > 0 && (
        <Section title={t.calls_detail_providers_asked()}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.calls_detail_col_provider()}</TableHead>
                <TableHead>{t.calls_detail_result()}</TableHead>
                <TableHead>{t.calls_detail_col_charged()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {call.attempts.map((attempt, position) => (
                <TableRow
                  // The same provider can be asked twice, so the order is the identity.
                  // biome-ignore lint/suspicious/noArrayIndexKey: attempts are never reordered
                  key={position}
                >
                  <TableCell className="font-mono">
                    {attempt.provider}
                  </TableCell>
                  <TableCell>{attemptStateMessage(attempt.state)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    ${attempt.charged_usd}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      {metadata.length > 0 && (
        <Section title={t.calls_detail_metadata()}>
          <Facts
            facts={metadata.map(
              ([name, value]) =>
                [mono(name), <span key={name}>{value}</span>] as const,
            )}
          />
        </Section>
      )}
    </Page>
  );
}
