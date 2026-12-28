import { Button } from "@duang-ai/ui/components/button";
import { Textarea } from "@duang-ai/ui/components/textarea";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";

const MAIL_PERMISSIONS = {
  "mail:user_mailbox.message:readonly": [
    "List and retrieve emails",
    "获取邮件列表和详情",
  ],
  "mail:user_mailbox.message.subject:read": [
    "Read subject lines",
    "读取邮件主题",
  ],
  "mail:user_mailbox.message.address:read": [
    "Read sender and recipient addresses",
    "读取发件人和收件人地址",
  ],
  "mail:user_mailbox.message.body:read": [
    "Read message bodies",
    "读取邮件正文",
  ],
} as const;

const MAIL_SCOPES: readonly string[] = Object.keys(MAIL_PERMISSIONS);

const DEFAULT_WORKSPACE_USER_SCOPES: readonly string[] = [
  "offline_access",
  "docx:document",
  "wiki:wiki:readonly",
  "bitable:app",
  "calendar:calendar",
  "contact:user.base:readonly",
  "im:chat:readonly",
  "im:message:readonly",
  ...MAIL_SCOPES,
];

const BUILTIN_WORKSPACE_SCOPES: Readonly<Record<string, readonly string[]>> = {
  feishu: DEFAULT_WORKSPACE_USER_SCOPES,
  lark: DEFAULT_WORKSPACE_USER_SCOPES,
};

const PURPOSES: Readonly<Record<string, readonly [string, string]>> = {
  ...MAIL_PERMISSIONS,
  offline_access: ["Keep the connection signed in", "保持登录，自动续期"],
  "docx:document": ["View and edit documents", "查看和编辑文档"],
  "wiki:wiki:readonly": ["Read wiki content", "读取知识库"],
  "bitable:app": ["Access and manage Base tables", "访问和管理多维表格"],
  "calendar:calendar": ["Access and manage calendars", "访问和管理日历"],
  "contact:user.base:readonly": [
    "Read basic contact information",
    "读取联系人基本信息",
  ],
  "im:chat:readonly": ["Read chat information", "读取群组信息"],
  "im:message:readonly": ["Read chat messages", "读取聊天消息"],
};

function CopyButton({ value, label }: { value: string; label?: string }) {
  const t = useM();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
      window.setTimeout(() => setStatus("idle"), 1800);
    } catch {
      setStatus("failed");
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="xs"
        className="shrink-0"
        onClick={() => void copy()}
        aria-label={label ?? `${t.common_copy()} ${value}`}
      >
        {status === "copied" ? <Check /> : <Copy />}
        <span aria-live="polite">
          {status === "copied" ? t.common_copied() : (label ?? t.common_copy())}
        </span>
      </Button>
      {status === "failed" && (
        <div role="alert" className="w-full text-xs text-muted-foreground">
          {t.shell_copy_failed()}
          <Textarea
            readOnly
            aria-label={label ?? value}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1 font-mono text-xs"
            value={value}
            rows={Math.min(value.split("\n").length + 1, 5)}
          />
        </div>
      )}
    </>
  );
}

export function CopyValue({ value }: { value: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2">
      <code dir="ltr" className="min-w-0 flex-1 select-all break-all text-xs">
        {value}
      </code>
      <CopyButton value={value} />
    </div>
  );
}

export function WorkspacePermissions({
  provider,
  identity,
}: {
  provider: string;
  identity: "tenant" | "user";
}) {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { workspaceScopes } = useConsoleOptions();
  const zh = locale === "zh-cn";
  const app = identity === "tenant";
  const scopes = app
    ? MAIL_SCOPES
    : (workspaceScopes?.[provider] ?? BUILTIN_WORKSPACE_SCOPES[provider] ?? []);
  const batch = JSON.stringify({ scopes: { [identity]: scopes } }, null, 2);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-foreground">
          {app
            ? t.conn_setup_perm_mail_heading()
            : t.conn_setup_perm_user_heading()}
        </span>
        <CopyButton
          value={scopes.join("\n")}
          label={t.conn_setup_perm_copy_all({ count: String(scopes.length) })}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {app ? t.conn_setup_perm_mail_desc() : t.conn_setup_perm_user_desc()}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-brand-text">
          {t.conn_setup_perm_batch_title()}
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-muted-foreground">
            {t.conn_setup_perm_batch_desc()}
          </p>
          <pre className="whitespace-pre-wrap break-all rounded-md border bg-muted/40 p-2 font-mono text-xs">
            {batch}
          </pre>
          <div>
            <CopyButton value={batch} label={t.conn_setup_perm_copy_json()} />
          </div>
        </div>
      </details>
      <ul className="divide-y rounded-lg border bg-card px-3">
        {scopes.map((scope) => (
          <li key={scope} className="grid gap-1 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                {PURPOSES[scope]?.[zh ? 1 : 0] ??
                  t.conn_setup_perm_code_fallback()}
              </span>
              <CopyButton value={scope} />
            </div>
            <code
              dir="ltr"
              className="block select-all font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]"
            >
              {scope.startsWith("mail:user_mailbox.") ? (
                <>
                  mail:user_mailbox.
                  <wbr />
                  {scope.slice("mail:user_mailbox.".length)}
                </>
              ) : (
                scope
              )}
            </code>
          </li>
        ))}
      </ul>
    </div>
  );
}
