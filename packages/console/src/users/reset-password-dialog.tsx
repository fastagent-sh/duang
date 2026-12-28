import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import { FieldGroup } from "@duang-ai/ui/components/field";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { PasswordField } from "./password-field";
import { passwordProblemMessage } from "./user-problems";
import { type User, useResetPassword } from "./users-queries";

/** Asks for the password to give someone who has lost theirs. */
export function ResetPasswordDialog({
  target,
  onClose,
}: {
  target: User;
  onClose(): void;
}) {
  const t = useM();
  const { reset, pending, problem } = useResetPassword();
  const [password, setPassword] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    reset(target.id, password, onClose);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>
              {t.users_reset_title({ name: target.name })}
            </DialogTitle>
            <DialogDescription>{t.users_reset_desc()}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <PasswordField
              id="reset-password"
              value={password}
              onChange={setPassword}
            />
          </FieldGroup>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {passwordProblemMessage(problem)}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common_cancel()}
            </Button>
            <Button type="submit" pending={pending}>
              {t.users_action_reset_password()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
