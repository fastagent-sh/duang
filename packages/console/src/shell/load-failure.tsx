import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import { RotateCw } from "lucide-react";
import { useM } from "../i18n";

/** What a page says when what it is about could not be loaded, and the way to ask again. */
export function LoadFailure({
  children,
  onRetry,
}: {
  children: string;
  onRetry(): void;
}) {
  const t = useM();
  return (
    // The action sits in the row beside the message rather than on the alert's corner, where a
    // button taller than a one-line message would run out of the alert's border.
    <Alert
      variant="destructive"
      className="flex items-center justify-between gap-3 py-1.5 has-data-[slot=alert-action]:pr-1.5"
    >
      <AlertDescription>{children}</AlertDescription>
      <AlertAction className="static shrink-0">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t.common_retry()}
          onClick={onRetry}
        >
          <RotateCw />
        </Button>
      </AlertAction>
    </Alert>
  );
}
