import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@duang-ai/ui/components/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@duang-ai/ui/components/input-group";
import { Dices } from "lucide-react";
import { useM } from "../i18n";
import { generatePassword } from "./generate-password";

/**
 * A password the administrator chooses to hand to someone, since there is no email to send it by.
 * It is shown as it is typed so that it can be read out, and it can be drawn for them instead.
 */
export function PasswordField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange(password: string): void;
}) {
  const t = useM();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t.common_password()}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={id}
          required
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton onClick={() => onChange(generatePassword())}>
            <Dices />
            {t.users_password_generate()}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription>{t.users_password_hint()}</FieldDescription>
    </Field>
  );
}
