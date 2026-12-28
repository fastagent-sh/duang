import { buttonVariants } from "@duang-ai/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import { Tabs, TabsList, TabsTrigger } from "@duang-ai/ui/components/tabs";
import { useState } from "react";
import { ClientLogo } from "../client-logo";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { serverOrigin } from "../lib/server-origin";
import { CopyField } from "../shell/copy-field";
import { Snippet } from "../shell/snippet";
import {
  type Action,
  type Client,
  clients,
  commandLineSteps,
  type Step,
} from "./agents";

/** A client's logo beside its name. */
function Named({ client }: { client: Client }) {
  return (
    <span className="flex items-center gap-2">
      <ClientLogo id={client.id} name={client.name} />
      {client.name}
    </span>
  );
}

function ActionView({ action }: { action: Action }) {
  const t = useM();
  if (action.kind === "link")
    return (
      <a
        className={`${buttonVariants({ size: "sm" })} mt-1 w-fit`}
        href={action.href}
        {...(action.external ? { target: "_blank", rel: "noreferrer" } : {})}
      >
        {action.label}
      </a>
    );
  if (action.kind === "snippet")
    return <Snippet label={action.snippet.label} text={action.snippet.text} />;
  return (
    <div className="grid gap-2">
      {action.fields.map((field) => (
        <div key={field.label} className="grid gap-1">
          <span className="text-xs text-muted-foreground">{field.label}</span>
          <CopyField
            value={field.value}
            label={field.label}
            copyLabel={t.overview_connect_copy_field({
              field: field.label.toLowerCase(),
            })}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * How to add this deployment to the tool a person uses: the command line, for an agent that runs
 * shell commands, or the MCP server of the client they pick. Each way is its steps, in order, each
 * with what it needs: the button, the fields, the command. The address is the server's, so it is
 * right for a deployment of one's own as well.
 */
export function ConnectAgent() {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const all = clients(serverOrigin(), locale);
  const [way, setWay] = useState<"cli" | "mcp">("cli");
  const [id, setId] = useState(all[0]?.id);
  const client = all.find((one) => one.id === id) ?? all[0];
  if (client === undefined) return null;
  const mcp = way === "mcp";
  return (
    <div className="grid w-full max-w-xl gap-6">
      <div className="grid gap-1.5">
        <Tabs
          value={way}
          onValueChange={(value) => setWay(value === "mcp" ? "mcp" : "cli")}
        >
          <TabsList aria-label={t.overview_connect_way_aria()}>
            <TabsTrigger value="cli">CLI</TabsTrigger>
            <TabsTrigger value="mcp">MCP</TabsTrigger>
          </TabsList>
        </Tabs>
        <p className="text-sm text-muted-foreground">
          {mcp ? t.overview_connect_mcp_when() : t.overview_connect_cli_when()}
        </p>
      </div>
      {mcp ? (
        <McpSteps client={client} all={all} setId={setId} />
      ) : (
        <Steps steps={commandLineSteps(serverOrigin(), locale)} />
      )}
    </div>
  );
}

/** A way's steps, numbered. */
function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="grid gap-5">
      {steps.map((step, index) => (
        <li key={step.title} className="grid grid-cols-[1.5rem_1fr] gap-3">
          <span
            aria-hidden
            className="mt-0.5 flex size-6 items-center justify-center rounded-full bg-muted text-xs font-medium"
          >
            {index + 1}
          </span>
          <div className="grid gap-1.5">
            <p className="text-sm font-medium">{step.title}</p>
            {step.detail !== undefined && (
              <p className="text-sm text-muted-foreground">{step.detail}</p>
            )}
            {step.action !== undefined && <ActionView action={step.action} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The MCP server added to the client a person picks. */
function McpSteps({
  client,
  all,
  setId,
}: {
  client: Client;
  all: readonly Client[];
  setId: (id: string) => void;
}) {
  const { productName = DEFAULT_PRODUCT_NAME } = useConsoleOptions();
  const t = useM();
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="font-medium">
          {t.overview_connect_use_in({ productName })}
        </span>
        <Select
          items={all.map((one) => ({ value: one.id, label: one.name }))}
          value={client.id}
          onValueChange={(value) => value && setId(value)}
        >
          <SelectTrigger
            aria-label={t.overview_connect_tool_aria()}
            className="min-w-44"
          >
            <SelectValue>{() => <Named client={client} />}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {all.map((one) => (
              <SelectItem key={one.id} value={one.id}>
                <Named client={one} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Steps steps={client.steps} />

      {client.caveat !== undefined && (
        <p className="text-sm text-muted-foreground">{client.caveat}</p>
      )}

      {client.byHand.length > 0 && (
        <details key={client.id} className="grid gap-3 text-sm">
          <summary className="w-fit cursor-pointer text-muted-foreground">
            {t.overview_connect_manual()}
          </summary>
          <div className="mt-3 grid gap-2">
            {client.byHand.map((snippet) => (
              <Snippet
                key={snippet.label}
                label={snippet.label}
                text={snippet.text}
              />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
