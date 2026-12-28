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
import { m, useM } from "../i18n";
import { userProblemMessage } from "./user-problems";
import { type User, useUserAction } from "./users-queries";

type ConfirmableAction = "ban" | "sign_out" | "remove";

function copyFor(action: ConfirmableAction, user: User) {
  switch (action) {
    case "ban":
      return {
        title: m.users_confirm_ban_title({ name: user.name }),
        description: m.users_confirm_ban_desc(),
        confirm: m.users_action_ban(),
      };
    case "sign_out":
      return {
        title: m.users_confirm_sign_out_title({ name: user.name }),
        description: m.users_confirm_sign_out_desc(),
        confirm: m.common_sign_out(),
      };
    case "remove":
      return {
        title: m.users_confirm_remove_title({ name: user.name }),
        description: m.users_confirm_remove_desc(),
        confirm: m.common_delete(),
      };
  }
}

export function ConfirmUserActionDialog({
  action,
  target,
  onClose,
}: {
  action: ConfirmableAction;
  target: User;
  onClose(): void;
}) {
  const t = useM();
  const { act, pending, problem } = useUserAction();
  const asked = copyFor(action, target);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{asked.title}</AlertDialogTitle>
          <AlertDialogDescription>{asked.description}</AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>{userProblemMessage(problem)}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant={action === "sign_out" ? "default" : "destructive"}
            pending={pending}
            onClick={() => act(action, target.id, onClose)}
          >
            {asked.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
