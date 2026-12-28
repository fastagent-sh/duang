import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { ExternalLink } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useLocale, useM } from "../i18n";
import type { ConnectionLinkPage } from "./connections-queries";
import { CopyValue, WorkspacePermissions } from "./workspace-permissions";

function registrationHint(app: string, zh: boolean): string {
  switch (app) {
    case "zoho-mail":
      return zh
        ? "在 Zoho API Console 选择 Server-based Application，将下方地址填入 Authorized Redirect URI。"
        : "Choose Server-based Application in Zoho API Console. Paste the address below into Authorized Redirect URI.";
    case "quickbooks":
      return zh
        ? "在 Intuit 创建应用并启用 QuickBooks Online Accounting。在 Production Keys & Credentials → Redirect URIs 添加下方地址。"
        : "Enable QuickBooks Online Accounting in your Intuit app. Add the address below under Production Keys & Credentials → Redirect URIs.";
    case "wordpress":
      return zh
        ? "在 WordPress.com 创建 Web 应用，将下方地址填入 Redirect URL。"
        : "Create a Web application on WordPress.com. Paste the address below into Redirect URL.";
    default:
      return zh
        ? "在应用的登录设置中，把下方地址添加为重定向地址并保存。"
        : "Add this address to the app’s allowed redirect URLs and save.";
  }
}

type SetupProps = {
  provider: ConnectionLinkPage["provider"];
  busy: boolean;
} & (
  | {
      app: NonNullable<ConnectionLinkPage["oauth_app"]>;
      error: string | null;
      onSave: (id: string, secret: string) => void;
      onCancel?: () => void;
    }
  | {
      app?: never;
      children: ReactNode;
    }
);

export function AppSetup(props: SetupProps) {
  const { provider, app, busy } = props;
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const zh = locale === "zh-cn";
  const lark = provider.name === "feishu" || provider.name === "lark";
  const [index, setIndex] = useState(0);
  const steps =
    app === undefined
      ? (["create", "permissions", "range", "publish", "credentials"] as const)
      : lark
        ? ([
            "create",
            "permissions",
            "redirect",
            "publish",
            "credentials",
          ] as const)
        : (["redirect", "credentials"] as const);
  const step = steps[index];
  const title = provider.title;

  const consoleLink = provider.key_source !== undefined && (
    <div>
      <a
        className={buttonVariants({ variant: "outline", size: "sm" })}
        href={provider.key_source.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t.conn_setup_open_console({ title })}
        <ExternalLink />
      </a>
    </div>
  );

  const headings = {
    create: t.conn_setup_heading_create({ title }),
    range: t.conn_setup_heading_range(),
    permissions:
      app === undefined
        ? t.conn_setup_heading_perm_mail()
        : t.conn_setup_heading_perm_workspace(),
    redirect: lark
      ? t.conn_setup_heading_redirect_lark()
      : t.conn_setup_heading_redirect_generic({ title }),
    publish: t.conn_setup_heading_publish(),
    credentials: t.conn_setup_heading_credentials(),
  };

  const idLabel = lark ? "App ID" : "Client ID";
  const secretLabel = lark ? "App Secret" : "Client Secret";

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3 border-t pt-3 text-sm leading-relaxed">
      <div aria-live="polite" className="grid shrink-0 gap-2">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
          <h2 className="text-base font-medium text-foreground">
            {step !== undefined && headings[step]}
          </h2>
          <span className="shrink-0">
            {t.conn_setup_step_progress({
              current: String(index + 1),
              total: String(steps.length),
            })}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>
      </div>

      <div
        key={step}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-0.5 py-1 [scrollbar-gutter:stable]"
      >
        {step === "create" && (
          <>
            <p className="text-muted-foreground">
              {t.conn_setup_create_desc()}
            </p>
            {consoleLink}
            <Button
              type="button"
              variant="ghost"
              className="w-full whitespace-normal"
              onClick={() => setIndex(steps.length - 1)}
            >
              {t.conn_setup_skip_to_credentials()}
            </Button>
          </>
        )}

        {step === "permissions" && (
          <WorkspacePermissions
            provider={provider.name}
            identity={app === undefined ? "tenant" : "user"}
          />
        )}

        {step === "range" && (
          <>
            <ol className="list-decimal space-y-2.5 pl-5 text-muted-foreground marker:font-medium marker:text-foreground">
              <li>{t.conn_setup_range_step1()}</li>
              <li>{t.conn_setup_range_step2()}</li>
              <li>{t.conn_setup_range_step3()}</li>
              <li>{t.conn_setup_range_step4()}</li>
            </ol>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-brand-text">
                {t.conn_setup_range_help_title()}
              </summary>
              <p className="mt-2 text-muted-foreground">
                {t.conn_setup_range_help_desc()}
              </p>
            </details>
            {consoleLink}
          </>
        )}

        {step === "redirect" && app !== undefined && (
          <>
            {!lark && consoleLink}
            <p className="text-muted-foreground">
              {lark
                ? t.conn_setup_redirect_lark_desc()
                : registrationHint(provider.name, zh)}
            </p>
            <CopyValue value={app.redirect_uri} />
          </>
        )}

        {step === "publish" && (
          <>
            <p className="text-muted-foreground">
              {app === undefined
                ? t.conn_setup_publish_tenant_desc()
                : t.conn_setup_publish_oauth_desc()}
            </p>
            <p className="text-muted-foreground">
              {t.conn_setup_publish_reopen_note()}
            </p>
          </>
        )}

        {step === "credentials" && (
          <>
            <p className="text-muted-foreground">
              {lark
                ? t.conn_setup_credentials_lark_desc()
                : t.conn_setup_credentials_generic_desc()}
            </p>
            {consoleLink}
            {props.app === undefined ? (
              props.children
            ) : (
              <form
                id="app-setup"
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const id = String(data.get("client_id") ?? "").trim();
                  const secret = String(data.get("client_secret") ?? "");
                  if (id !== "" && secret !== "") props.onSave(id, secret);
                }}
              >
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="setup-id">{idLabel}</FieldLabel>
                    <Input
                      id="setup-id"
                      name="client_id"
                      required
                      pattern=".*\S.*"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      defaultValue={props.app.client_id ?? ""}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="setup-secret">
                      {secretLabel}
                    </FieldLabel>
                    <Input
                      id="setup-secret"
                      type="text"
                      className="[-webkit-text-security:disc]"
                      name="client_secret"
                      required
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      data-1p-ignore
                      data-lpignore="true"
                    />
                  </Field>
                </FieldGroup>
                <p className="text-xs text-muted-foreground">
                  {t.conn_setup_oauth_encrypt_note()}
                </p>
                {props.error !== null && (
                  <Alert variant="destructive">
                    <AlertDescription>{props.error}</AlertDescription>
                  </Alert>
                )}
              </form>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t pt-3">
        {props.app?.configured && props.onCancel !== undefined && (
          <Button
            type="button"
            disabled={busy}
            variant="ghost"
            onClick={props.onCancel}
          >
            {t.common_cancel()}
          </Button>
        )}
        {index > 0 && (
          <Button
            type="button"
            disabled={busy}
            variant="outline"
            onClick={() => setIndex(index - 1)}
          >
            {t.conn_setup_back()}
          </Button>
        )}
        {step === "credentials" ? (
          <Button
            type="submit"
            key="save"
            form={app !== undefined ? "app-setup" : "key-setup"}
            pending={busy}
            className="flex-1"
          >
            {app !== undefined ? t.conn_oauth_app_save() : t.common_connect()}
          </Button>
        ) : (
          <Button
            type="button"
            className="flex-1"
            onClick={() => setIndex(index + 1)}
          >
            {t.conn_setup_next()}
          </Button>
        )}
      </div>
    </section>
  );
}
