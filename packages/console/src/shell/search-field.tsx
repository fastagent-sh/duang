import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@duang-ai/ui/components/input-group";
import { Search } from "lucide-react";

/** A box to narrow a list on a page by what a person types; the page does the narrowing. */
export function SearchField({
  label,
  value,
  onChange,
  className,
}: {
  /** What is searched, which names the box: `Search providers`. */
  label: string;
  value: string;
  onChange(value: string): void;
  className?: string;
}) {
  return (
    <InputGroup className={className ?? "max-w-md bg-card"}>
      <InputGroupAddon>
        <Search />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </InputGroup>
  );
}

/** Whether any of the words holds what was typed, without regard to case or the spaces around it. */
export function matches(typed: string, words: readonly string[]): boolean {
  const wanted = typed.trim().toLowerCase();
  return (
    wanted === "" || words.some((word) => word.toLowerCase().includes(wanted))
  );
}
