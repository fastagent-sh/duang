import { Button } from "@duang-ai/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useM } from "../i18n";
import { useCopy } from "./use-copy";

/** How much of a long value is shown; copying gives all of it. */
export const SHOWN_CHARACTERS = 20_000;

/** Data to be read and copied, as indented JSON: the first part when there is a great deal. */
export function CodeBlock({
  value,
  marked,
  label,
  copyLabel,
}: {
  value: unknown;
  /** A key whose value is marked as it is read: the lines from the key to where its value ends. */
  marked?: string;
  /** What it is, for those who cannot see it. */
  label: string;
  /** What the copy button is called. */
  copyLabel: string;
}) {
  const t = useM();
  const text = JSON.stringify(value, null, 2) ?? "";
  const { copied, copy } = useCopy(text);
  const cut = text.length > SHOWN_CHARACTERS;
  return (
    <div className="grid gap-1.5">
      <div className="relative min-w-0">
        <section
          // A region that scrolls must be reachable by keyboard.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls
          tabIndex={0}
          aria-label={label}
          className="max-h-96 overflow-auto rounded-lg border bg-muted/40 p-3 pr-20"
        >
          <pre className="w-max min-w-full font-mono text-xs">
            {linesOf(cut ? text.slice(0, SHOWN_CHARACTERS) : text, marked).map(
              (line) => (
                <span
                  key={line.number}
                  data-marked={line.marked ? "" : undefined}
                  className={
                    line.marked
                      ? "-mr-20 -ml-3 block bg-destructive-subtle pr-20 pl-2.5 text-destructive-text shadow-[inset_2px_0_0_var(--destructive)]"
                      : "block"
                  }
                >
                  {line.text === "" ? " " : line.text}
                </span>
              ),
            )}
          </pre>
        </section>
        <Button
          variant="outline"
          size="xs"
          className="absolute top-2 right-2"
          aria-label={copyLabel}
          onClick={copy}
        >
          {copied === "yes" ? <Check /> : <Copy />}
          {copied === "yes" ? t.common_copied() : t.common_copy()}
        </Button>
      </div>
      {cut && (
        <p className="text-xs text-muted-foreground">
          {t.shell_code_truncated({
            shown: SHOWN_CHARACTERS.toLocaleString(),
            total: text.length.toLocaleString(),
          })}
        </p>
      )}
      {copied === "no" && (
        <p className="text-sm text-destructive" role="alert">
          {t.shell_copy_failed()}
        </p>
      )}
    </div>
  );
}

interface Line {
  readonly number: number;
  readonly text: string;
  readonly marked: boolean;
}

/**
 * The text by line. The first line of `key`'s value, and those after it up to the line that
 * closes the value (at the same indent), are marked.
 */
function linesOf(text: string, key: string | undefined): Line[] {
  const lines = text.split("\n");
  const start =
    key === undefined
      ? -1
      : lines.findIndex((line) => line.trimStart().startsWith(`"${key}": `));
  let end = start;
  if (start >= 0) {
    const indent = lines[start]?.length ?? 0;
    const opened = lines[start]?.trimStart().length ?? 0;
    const indentOf = indent - opened;
    const last = lines[start]?.trimEnd().at(-1);
    if (last === "{" || last === "[") {
      end = lines.findIndex(
        (line, number) =>
          number > start &&
          line.length - line.trimStart().length === indentOf &&
          /^[}\]]/.test(line.trimStart()),
      );
      if (end < 0) end = lines.length - 1;
    }
  }
  return lines.map((line, number) => ({
    number,
    text: line,
    marked: start >= 0 && number >= start && number <= end,
  }));
}
