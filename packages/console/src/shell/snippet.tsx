import { Button } from "@duang-ai/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useM } from "../i18n";
import { useCopy } from "./use-copy";

/** Text to run or paste, as it is written, with its button: one line or several. */
export function Snippet({ text, label }: { text: string; label: string }) {
  const t = useM();
  const { copied, copy } = useCopy(text);
  return (
    <div className="grid gap-1.5">
      <div className="relative">
        <section
          // A region that scrolls must be reachable by keyboard.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls
          tabIndex={0}
          aria-label={label}
          className="overflow-x-auto rounded-lg border bg-muted/40 p-3 pr-24"
        >
          <pre className="font-mono text-xs whitespace-pre-wrap break-words">
            {text}
          </pre>
        </section>
        <Button
          variant="outline"
          size="sm"
          className="absolute top-2 right-2"
          aria-label={t.shell_snippet_copy({
            label: `${label.charAt(0).toLowerCase()}${label.slice(1)}`,
          })}
          onClick={copy}
        >
          {copied === "yes" ? <Check /> : <Copy />}
          {copied === "yes" ? t.common_copied() : t.common_copy()}
        </Button>
      </div>
      {copied === "no" && (
        <p className="text-sm text-destructive" role="alert">
          {t.shell_copy_failed()}
        </p>
      )}
    </div>
  );
}
