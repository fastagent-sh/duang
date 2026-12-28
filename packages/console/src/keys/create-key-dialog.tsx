import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import { Field, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { CopyField } from "../shell/copy-field";
import { keyProblemMessage } from "./key-problems";
import { type CreatedKey, useCreateKey } from "./keys-queries";

/** Makes a key, and then shows it: that is the only time it is shown. */
export function CreateKeyDialog({
  teamId,
  onClose,
}: {
  teamId: string;
  onClose(): void;
}) {
  const t = useM();
  const { createKey, pending, problem } = useCreateKey(teamId);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<CreatedKey | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    createKey(name, setCreated);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      // A click beside the key must not lose it.
      disablePointerDismissal={created !== null}
    >
      <DialogContent>
        {created === null ? (
          <form className="grid gap-4" onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{t.key_create_title()}</DialogTitle>
              <DialogDescription>{t.key_create_desc()}</DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="key-name">{t.common_name()}</FieldLabel>
              <Input
                id="key-name"
                required
                maxLength={32}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {problem !== null && (
              <Alert variant="destructive">
                <AlertDescription>
                  {keyProblemMessage(problem)}
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" pending={pending}>
                {t.key_create_submit()}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <SecretKey created={created} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SecretKey({
  created,
  onDone,
}: {
  created: CreatedKey;
  onDone(): void;
}) {
  const t = useM();
  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t.key_created_title()}</DialogTitle>
        <DialogDescription>{t.key_created_desc()}</DialogDescription>
      </DialogHeader>
      <CopyField
        value={created.key}
        label={t.common_api_key()}
        copyLabel={t.common_copy()}
      />
      <DialogFooter>
        <Button onClick={onDone}>{t.common_done()}</Button>
      </DialogFooter>
    </div>
  );
}
