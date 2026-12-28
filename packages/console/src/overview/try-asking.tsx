import { Button } from "@duang-ai/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useM } from "../i18n";
import { useCopy } from "../shell/use-copy";

function Example({ text }: { text: string }) {
  const t = useM();
  const { copied, copy } = useCopy(text);
  return (
    <li className="flex items-center gap-3 py-2">
      <span>{text}</span>
      <Button
        className="ml-auto"
        variant="ghost"
        size="sm"
        aria-label={t.overview_try_copy_aria({ text })}
        onClick={copy}
      >
        {copied === "yes" ? <Check /> : <Copy />}
        {copied === "yes" ? t.common_copied() : t.common_copy()}
      </Button>
    </li>
  );
}

/** What a person can copy and send to their agent, to see what it can do, one to a line. */
export function TryAsking({ examples }: { examples: readonly string[] }) {
  return (
    <ul className="divide-y border-y text-sm">
      {examples.map((text) => (
        <Example key={text} text={text} />
      ))}
    </ul>
  );
}
