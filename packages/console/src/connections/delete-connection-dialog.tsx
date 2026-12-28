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
import { connectionProblemMessage } from "./connection-problems";
import { type Connection, useDeleteConnection } from "./connections-queries";

export function DeleteConnectionDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: Connection;
  onClose(): void;
}) {
  const t = useM();
  const { deleteConnection, pending, problem } = useDeleteConnection(teamId);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t.conn_delete_title({ name: target.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t.conn_delete_desc()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {problem !== null && (
          <Alert variant="destructive">
            <AlertDescription>
              {connectionProblemMessage(problem)}
            </AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            onClick={() => deleteConnection(target.id, onClose)}
          >
            {t.common_delete()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
