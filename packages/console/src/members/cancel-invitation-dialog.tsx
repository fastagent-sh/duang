import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@duang-ai/ui/components/alert-dialog";
import { useM } from "../i18n";
import { memberProblemMessage } from "./member-problems";
import { type Invitation, useCancelInvitation } from "./members-queries";

export function CancelInvitationDialog({
  team,
  target,
  onClose,
}: {
  team: { id: string; name: string };
  target: Invitation;
  onClose(): void;
}) {
  const t = useM();
  const { cancelInvitation, pending, problem } = useCancelInvitation(team.id);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.invite_cancel_title({ email: target.email })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t.invite_cancel_desc({ teamName: team.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>{memberProblemMessage(problem)}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_keep()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={() => cancelInvitation(target.id, onClose)}
          >
            {t.invite_cancel_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
