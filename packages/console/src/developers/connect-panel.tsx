import { useM } from "../i18n";
import { serverOrigin } from "../lib/server-origin";
import { mcpUrl } from "../overview/agents";
import { callUrl } from "../overview/call-url";
import { CopyField } from "../shell/copy-field";
import { Link } from "../shell/routing";
import { Section } from "../shell/section";
import { TabIntro } from "../shell/section-layout";
import { useTeam } from "../teams/team-layout";

/** The protocol addresses and authentication; adding and managing agents belongs in Agents. */
export function ConnectPanel() {
  const team = useTeam();
  const t = useM();
  return (
    <>
      <TabIntro>
        {t.dev_connect_intro_prefix()}
        <Link
          className="underline underline-offset-4"
          to={`/teams/${team.id}/agents`}
        >
          {t.agents_title()}
        </Link>
        {t.dev_connect_intro_suffix()}
      </TabIntro>
      <div className="grid min-w-0 max-w-xl gap-6">
        <Section title="MCP">
          <CopyField
            value={mcpUrl(serverOrigin())}
            label={t.dev_mcp_label()}
            copyLabel={t.dev_mcp_copy()}
          />
          <p className="text-sm text-muted-foreground">
            {t.dev_mcp_auth_note()}
          </p>
        </Section>
        <Section title="HTTP">
          <CopyField
            value={callUrl()}
            label={t.dev_http_label()}
            copyLabel={t.dev_http_copy()}
          />
          <p className="text-sm text-muted-foreground">
            {t.dev_http_auth_note()}
          </p>
        </Section>
      </div>
    </>
  );
}
