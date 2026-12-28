import { Button } from "@duang-ai/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useM } from "../i18n";
import { useCopy } from "./use-copy";

/** A small, quiet way to copy a value that is shown beside it, where copying it is not the point. */
export function CopyIconButton({
  value,
  label,
}: {
  value: string;
  /** What the button is called. */
  label: string;
}) {
  const t = useM();
  const { copied, copy } = useCopy(value);
  return (
    <>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        title={copied === "yes" ? t.common_copied() : label}
        onClick={copy}
      >
        {copied === "yes" ? <Check /> : <Copy />}
      </Button>
      {copied === "no" && (
        <span className="text-xs text-destructive" role="alert">
          {t.shell_copy_failed()}
        </span>
      )}
    </>
  );
}
