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
import { type CustomProvider, useRemoveProvider } from "./providers-queries";

export function RemoveProviderDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: CustomProvider;
  onClose(): void;
}) {
  const t = useM();
  const { remove, pending, problem } = useRemoveProvider(teamId);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.providers_remove_title({ name: target.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t.providers_remove_desc({ baseUrl: target.base_url })}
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
            {t.common_remove()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
