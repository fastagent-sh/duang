import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@duang-ai/ui/components/input-group";
import { Check, Copy } from "lucide-react";
import { useM } from "../i18n";
import { useCopy } from "./use-copy";

/** A value to be copied and not edited: shown whole, selected when it is focused, with its button. */
export function CopyField({
  value,
  label,
  copyLabel,
  monospace = true,
}: {
  value: string;
  /** What the field is called. */
  label: string;
  /** What the button is called. */
  copyLabel: string;
  monospace?: boolean;
}) {
  const t = useM();
  const { copied, copy } = useCopy(value);
  return (
    <div className="grid gap-1.5">
      <InputGroup
        className={
          copied === "yes" ? "border-control-border-active" : undefined
        }
      >
        <InputGroupInput
          readOnly
          aria-label={label}
          className={monospace ? "font-mono" : ""}
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
        <InputGroupAddon
          align="inline-end"
          className="h-full p-0 has-[>button]:mr-0"
        >
          <InputGroupButton
            variant="outline"
            className="h-full rounded-none rounded-r-[calc(var(--radius-md)-1px)] border-0 border-l bg-clip-border px-2.5 focus-visible:-outline-offset-2 active:not-aria-[haspopup]:translate-y-0 data-copied:border-control-border-active data-copied:bg-success-subtle data-copied:text-success-text"
            data-copied={copied === "yes" || undefined}
            aria-label={copyLabel}
            onClick={copy}
          >
            {copied === "yes" ? <Check /> : <Copy />}
            {copied === "yes" ? t.common_copied() : t.common_copy()}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {copied === "no" && (
        <p className="text-sm text-destructive-text" role="alert">
          {t.shell_copy_failed()}
        </p>
      )}
    </div>
  );
}
