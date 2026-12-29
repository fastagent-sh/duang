import { Button } from "@duang-ai/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useM } from "../i18n";

/** Puts a link on the clipboard without changing width between states so table columns never shift. */
export function CopyLinkButton({
  link,
  label,
  className,
}: {
  link: string;
  label: string;
  className?: string;
}) {
  const t = useM();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  useEffect(() => {
    if (copied !== "yes") return;
    const timer = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className={className ? `justify-start ${className}` : "justify-start"}
      aria-label={label}
      onClick={copy}
    >
      {copied === "yes" ? <Check /> : <Copy />}
      <span className="inline-grid text-left">
        <span aria-hidden className="invisible col-start-1 row-start-1">
          {t.invite_copy_link()}
        </span>
        <span className="col-start-1 row-start-1">
          {copied === "yes"
            ? t.common_copied()
            : copied === "no"
              ? t.common_failed()
              : t.invite_copy_link()}
        </span>
      </span>
    </Button>
  );
}
