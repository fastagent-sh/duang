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
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { PasswordField } from "./password-field";
import { createUserProblemMessage } from "./user-problems";
import { useCreateUser } from "./users-queries";

/** Asks who to let in and with what password. They can sign in with it at once. */
export function CreateUserDialog({ onClose }: { onClose(): void }) {
  const t = useM();
  const { createUser, pending, problem } = useCreateUser();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    createUser(email, name, password, onClose);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form className="grid gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t.users_create_title()}</DialogTitle>
            <DialogDescription>{t.users_create_desc()}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="user-email">{t.common_email()}</FieldLabel>
              <Input
                id="user-email"
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="user-name">{t.common_name()}</FieldLabel>
              <Input
                id="user-name"
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <FieldDescription>{t.users_create_name_hint()}</FieldDescription>
            </Field>
            <PasswordField
              id="user-password"
              value={password}
              onChange={setPassword}
            />
          </FieldGroup>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {createUserProblemMessage(problem)}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common_cancel()}
            </Button>
            <Button type="submit" pending={pending}>
              {t.users_create_submit()}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
