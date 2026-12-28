import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import { useM } from "../i18n";
import type { ConnectableProvider } from "./connections-queries";

/**
 * What a person is offered to connect a provider that is approved on its own site: one button,
 * which sends them there. Nothing is pasted, so there is nothing to fill in.
 */
export function ApproveForm({
  provider,
  problem,
  pending,
  onCancel,
  onApprove,
}: {
  provider: ConnectableProvider;
  problem: string | null;
  pending: boolean;
  onCancel?(): void;
  onApprove(): void;
}) {
  const t = useM();
  return (
    <div className="grid gap-4">
      {problem !== null && (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t.common_cancel()}
          </Button>
        )}
        <Button type="button" pending={pending} onClick={onApprove}>
          {t.conn_continue_to({ title: provider.title })}
        </Button>
      </div>
    </div>
  );
}
