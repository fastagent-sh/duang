import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import { Field, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { connectionProblemMessage } from "./connection-problems";
import { type Connection, useRenameConnection } from "./connections-queries";

export function RenameConnectionDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: Connection;
  onClose(): void;
}) {
  const t = useM();
  const { renameConnection, pending, problem } = useRenameConnection(teamId);
  const [name, setName] = useState(target.name);

  function submit(event: FormEvent) {
    event.preventDefault();
    renameConnection(target.id, name, onClose);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t.conn_rename_title()}</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="new-connection-name">
              {t.common_name()}
            </FieldLabel>
            <Input
              id="new-connection-name"
              required
              maxLength={64}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {connectionProblemMessage(problem)}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex justify-end">
            <Button type="submit" pending={pending}>
              {t.common_save()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
