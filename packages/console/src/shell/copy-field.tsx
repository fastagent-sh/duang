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
      <InputGroup>
        <InputGroupInput
          readOnly
          aria-label={label}
          className={monospace ? "font-mono" : ""}
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton aria-label={copyLabel} onClick={copy}>
            {copied === "yes" ? <Check /> : <Copy />}
            {copied === "yes" ? t.common_copied() : t.common_copy()}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {copied === "no" && (
        <p className="text-sm text-destructive" role="alert">
          {t.shell_copy_failed()}
        </p>
      )}
    </div>
  );
}
