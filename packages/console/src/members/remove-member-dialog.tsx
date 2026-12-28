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
import { type Member, useRemoveMember } from "./members-queries";

export function RemoveMemberDialog({
  team,
  target,
  onClose,
}: {
  team: { id: string; name: string };
  target: Member;
  onClose(): void;
}) {
  const t = useM();
  const { removeMember, pending, problem } = useRemoveMember(team.id);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.members_remove_title({ name: target.user.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t.members_remove_desc({ teamName: team.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>{memberProblemMessage(problem)}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={() => removeMember(target.id, onClose)}
          >
            {t.common_remove()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
