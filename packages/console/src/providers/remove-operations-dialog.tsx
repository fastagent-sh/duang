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
import { removeProblemMessage } from "./provider-problems";
import { type CustomProvider, useRemoveOperations } from "./providers-queries";

export function RemoveOperationsDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: CustomProvider;
  onClose(): void;
}) {
  const t = useM();
  const { remove, pending, problem } = useRemoveOperations(teamId);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.providers_remove_ops_title({ name: target.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t.providers_remove_ops_desc({ baseUrl: target.base_url })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>{removeProblemMessage(problem)}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={() => remove(target.name, onClose)}
          >
            {t.providers_action_remove_ops()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
