import type { AuthField } from "@duang-ai/api/management";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import { ExternalLink } from "lucide-react";
import { type FormEvent, useState } from "react";
import { m, useM } from "../i18n";
import { Words } from "../sources/words";
import type { ConnectableProvider } from "./connections-queries";

function initialSecret(fields: readonly AuthField[]): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const field of fields) {
    const first = field.options?.[0];
    if (first !== undefined) initial[field.name] = first.value;
  }
  return initial;
}

/** What a person is asked for to connect an account to a provider, and where to get it. */
export function SecretForm({
  provider,
  problem,
  pending,
  formId,
  hideKeySource,
  hideActions,
  onCancel,
  onSubmit,
}: {
  provider: ConnectableProvider;
  problem: string | null;
  pending: boolean;
  formId?: string;
  hideKeySource?: boolean;
  hideActions?: boolean;
  onCancel?(): void;
  onSubmit(given: { secret: Record<string, string>; name?: string }): void;
}) {
  const t = useM();
  const [secret, setSecret] = useState<Record<string, string>>(() =>
    initialSecret(provider.fields),
  );
  const [name, setName] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ secret, ...(name.trim() === "" ? {} : { name }) });
  }

  return (
    <form id={formId} className="grid gap-4" onSubmit={submit}>
      {!hideKeySource && provider.key_source !== undefined && (
        <div className="grid justify-items-start gap-3">
          <a
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-text underline underline-offset-4 [&_svg]:size-3.5"
            href={provider.key_source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t.conn_secret_get_link({
              title: provider.title,
              secretKind: secretName(provider.fields),
            })}
            <ExternalLink />
          </a>
          <ol className="grid w-full list-inside list-decimal gap-1 text-sm text-muted-foreground [&_li]:[overflow-wrap:anywhere]">
            {provider.key_source.steps.map((step) => (
              <li key={step}>
                <Words text={step} />
              </li>
            ))}
          </ol>
        </div>
      )}
      <FieldGroup>
        {provider.fields.map((field) => {
          const label = fieldLabel(field);
          if (field.options !== undefined && field.options.length > 0) {
            const current = secret[field.name] ?? field.options[0]?.value ?? "";
            const selected = field.options.find((opt) => opt.value === current);
            return (
              <Field key={field.name}>
                <FieldLabel htmlFor={`field-${field.name}`}>{label}</FieldLabel>
                <Select
                  items={field.options.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                  value={current}
                  onValueChange={(value) => {
                    if (value) setSecret({ ...secret, [field.name]: value });
                  }}
                >
                  <SelectTrigger id={`field-${field.name}`} className="w-full">
                    <SelectValue>{selected?.label ?? current}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            );
          }
          return (
            <Field key={field.name}>
              <FieldLabel htmlFor={`field-${field.name}`}>{label}</FieldLabel>
              <Input
                id={`field-${field.name}`}
                // Not `type="password"`: a browser takes such a field for the person's own password
                // and offers to save it, or to replace the one it has for this site, with the
                // provider's key, and `autoComplete="off"` does not stop it. The dots are drawn
                // instead for secret fields; non-secret routing labels stay visible.
                type="text"
                className={
                  field.secret ? "[-webkit-text-security:disc]" : undefined
                }
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                required
                placeholder={
                  field.placeholder ??
                  t.conn_secret_placeholder({
                    title: provider.title,
                    field: label,
                  })
                }
                value={secret[field.name] ?? ""}
                onChange={(event) =>
                  setSecret({ ...secret, [field.name]: event.target.value })
                }
              />
            </Field>
          );
        })}
        <Field>
          <FieldLabel htmlFor="connection-name">
            {t.conn_name_optional()}
          </FieldLabel>
          <Input
            id="connection-name"
            maxLength={64}
            placeholder={provider.title}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </FieldGroup>
      {problem !== null && (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {!hideActions && (
        <div className="flex justify-end gap-2">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              {t.common_cancel()}
            </Button>
          )}
          <Button type="submit" pending={pending}>
            {t.common_connect()}
          </Button>
        </div>
      )}
    </form>
  );
}

/** A field as a person reads it: explicit label first, then `key` as "API key". */
export function fieldLabel(field: AuthField): string {
  if (field.label !== undefined) return field.label;
  return field.name === "key" ? m.common_api_key() : field.name;
}

/** What the secret is called when it is spoken of whole. */
function secretName(fields: readonly AuthField[]): string {
  return fields.length === 1 && fields[0]?.name === "key"
    ? m.common_api_key()
    : m.common_credentials();
}
