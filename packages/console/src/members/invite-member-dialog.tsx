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
import { Input } from "@duang-ai/ui/components/input";
import { Label } from "@duang-ai/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import { UserPlus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { CopyField } from "../shell/copy-field";
import { invitationLink } from "./invitation-link";
import { inviteProblemMessage } from "./member-problems";
import {
  type Invitation,
  type MailDelivery,
  type Role,
  useInvite,
} from "./members-queries";

// Mirrors `emailAddress` in `@duang-ai/server`. Checked only on submit so typing never
// triggers browser validation popups on every keystroke.
const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(value: string): boolean {
  return value.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(value);
}

/** Focused dialog for inviting one teammate and optionally sharing the direct invite link. */
export function InviteMemberDialog({
  teamId,
  open,
  onOpenChange,
}: {
  teamId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const t = useM();
  const { invite, pending, problem, reset } = useInvite(teamId);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [invalidEmail, setInvalidEmail] = useState(false);
  const [sent, setSent] = useState<{
    invitation: Invitation;
    mailDelivery: MailDelivery;
  } | null>(null);

  const roles = [
    { value: "member", label: t.common_role_member() },
    { value: "owner", label: t.common_role_owner() },
  ] as const;

  function resetForm() {
    setEmail("");
    setRole("member");
    setInvalidEmail(false);
    setSent(null);
    reset();
  }

  function handleOpenChange(next: boolean) {
    if (!next && pending) return;
    if (!next) resetForm();
    onOpenChange(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const target = email.trim();
    if (!isValidEmail(target)) {
      reset();
      setInvalidEmail(true);
      return;
    }
    setInvalidEmail(false);
    invite(target, role, (result) => {
      setEmail("");
      setInvalidEmail(false);
      setSent(result);
    });
  }

  const activeProblem = invalidEmail ? "email_invalid" : problem;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.members_invite_section()}</DialogTitle>
          <DialogDescription>{t.invite_dialog_desc()}</DialogDescription>
        </DialogHeader>

        {sent !== null ? (
          <div className="grid gap-4">
            {sent.mailDelivery === "failed" ? (
              <Alert variant="destructive">
                <AlertDescription>
                  {t.invite_mail_failed({ email: sent.invitation.email })}
                </AlertDescription>
              </Alert>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t.invite_sent_copy_hint({ email: sent.invitation.email })}
              </p>
            )}
            <CopyField
              value={invitationLink(sent.invitation.id)}
              label={t.invite_col_link()}
              copyLabel={t.invite_copy_link()}
            />
            <DialogFooter>
              <Button variant="outline" onClick={resetForm}>
                {t.invite_another()}
              </Button>
              <Button onClick={() => handleOpenChange(false)}>
                {t.common_done()}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form noValidate className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-2">
              <Label htmlFor="invite-email">{t.invite_email_aria()}</Label>
              <Input
                id="invite-email"
                type="email"
                maxLength={MAX_EMAIL_LENGTH}
                autoComplete="off"
                autoFocus
                aria-invalid={activeProblem === "email_invalid"}
                placeholder="name@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (invalidEmail) setInvalidEmail(false);
                  if (problem !== null) reset();
                }}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="invite-role">{t.common_role()}</Label>
              <Select
                items={roles}
                value={role}
                onValueChange={(value) => value && setRole(value as Role)}
              >
                <SelectTrigger id="invite-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((one) => (
                    <SelectItem key={one.value} value={one.value}>
                      {one.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {activeProblem !== null && (
              <Alert variant="destructive">
                <AlertDescription>
                  {inviteProblemMessage(activeProblem)}
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => handleOpenChange(false)}
              >
                {t.common_cancel()}
              </Button>
              <Button type="submit" pending={pending}>
                <UserPlus />
                {t.invite_submit()}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
