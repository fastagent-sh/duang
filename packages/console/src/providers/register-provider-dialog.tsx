import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import { type FormEvent, useState } from "react";
import { m, useM } from "../i18n";
import {
  fieldsOf,
  injectionOf,
  type Placed,
  type Placement,
  STARTING,
} from "./injection";
import { registerProblemMessage } from "./provider-problems";
import { type CustomProvider, useRegisterProvider } from "./providers-queries";

function askedFor(placement: Placement) {
  switch (placement) {
    case "header":
      return {
        first: m.providers_ask_header_first(),
        second: m.providers_ask_header_second(),
        secondHint: m.providers_ask_header_hint({ key: "{key}" }),
      };
    case "query":
      return {
        first: m.providers_ask_query_first(),
        second: m.providers_ask_query_second(),
        secondHint: m.providers_ask_query_hint({ key: "{key}" }),
      };
    case "body":
      return {
        first: m.providers_ask_body_first(),
        second: m.providers_ask_body_second(),
        secondHint: m.providers_ask_body_hint({ key: "{key}" }),
      };
    case "basic":
      return {
        first: m.providers_ask_basic_first(),
        second: m.providers_ask_basic_second(),
        secondHint: m.providers_ask_basic_hint({
          key: "{key}",
          password: "{password}",
        }),
      };
  }
}

/**
 * Registers an API the catalog does not have: what calls name it, where it is, and where its
 * secret goes. No secret is asked for here; that is the connection's, added next.
 */
export function RegisterProviderDialog({
  teamId,
  onClose,
  onRegistered,
}: {
  teamId: string;
  onClose(): void;
  onRegistered(provider: CustomProvider): void;
}) {
  const t = useM();
  const { register, pending, problem } = useRegisterProvider(teamId);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [placed, setPlaced] = useState<Placed>(STARTING.header);
  const asked = askedFor(placed.placement);
  const placements = [
    { value: "header" as const, label: t.providers_placement_header() },
    { value: "query" as const, label: t.providers_placement_query() },
    { value: "basic" as const, label: t.providers_placement_basic() },
    { value: "body" as const, label: t.providers_placement_body() },
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    const inject = [injectionOf(placed)];
    const fields = fieldsOf(inject);
    register(
      {
        name: name.trim(),
        base_url: baseUrl.trim(),
        inject,
        ...(fields === undefined ? {} : { fields }),
      },
      onRegistered,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t.providers_register_button()}</DialogTitle>
            <DialogDescription>{t.providers_register_desc()}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="provider-name">{t.common_name()}</FieldLabel>
              <Input
                id="provider-name"
                required
                maxLength={64}
                autoComplete="off"
                placeholder="acme-api"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <FieldDescription>
                {t.providers_register_name_hint()}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="provider-base-url">
                {t.providers_register_base_url()}
              </FieldLabel>
              <Input
                id="provider-base-url"
                type="url"
                required
                maxLength={2048}
                autoComplete="off"
                placeholder="https://api.acme.com/v1"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
              />
              <FieldDescription>
                {t.providers_register_base_url_hint()}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="provider-placement">
                {t.providers_register_placement()}
              </FieldLabel>
              <Select
                items={placements}
                value={placed.placement}
                onValueChange={(value) =>
                  value && setPlaced(STARTING[value as Placement])
                }
              >
                <SelectTrigger id="provider-placement" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {placements.map((one) => (
                    <SelectItem key={one.value} value={one.value}>
                      {one.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="provider-first">{asked.first}</FieldLabel>
                <Input
                  id="provider-first"
                  required
                  maxLength={512}
                  autoComplete="off"
                  value={placed.first}
                  onChange={(event) =>
                    setPlaced({ ...placed, first: event.target.value })
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="provider-second">
                  {asked.second}
                </FieldLabel>
                <Input
                  id="provider-second"
                  required
                  maxLength={512}
                  autoComplete="off"
                  value={placed.second}
                  onChange={(event) =>
                    setPlaced({ ...placed, second: event.target.value })
                  }
                />
              </Field>
            </div>
            <FieldDescription>{asked.secondHint}</FieldDescription>
          </FieldGroup>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {registerProblemMessage(problem)}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common_cancel()}
            </Button>
            <Button type="submit" pending={pending}>
              {t.providers_register_submit()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
