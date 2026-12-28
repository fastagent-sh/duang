import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import { Field, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { keyProblemMessage } from "./key-problems";
import { type TeamKey, useRenameKey } from "./keys-queries";

export function RenameKeyDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: TeamKey;
  onClose(): void;
}) {
  const t = useM();
  const { renameKey, pending, problem } = useRenameKey(teamId);
  const [name, setName] = useState(target.name ?? "");

  function submit(event: FormEvent) {
    event.preventDefault();
    renameKey(target.id, name, onClose);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t.key_rename_title()}</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="new-key-name">{t.common_name()}</FieldLabel>
            <Input
              id="new-key-name"
              required
              maxLength={32}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>{keyProblemMessage(problem)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" pending={pending}>
              {t.common_save()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
