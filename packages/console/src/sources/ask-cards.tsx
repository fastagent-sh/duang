import { Bubble, BubbleContent } from "@duang-ai/ui/components/bubble";
import { Button } from "@duang-ai/ui/components/button";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@duang-ai/ui/components/message";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@duang-ai/ui/components/trace";
import { Check, Copy, RotateCcw, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { m, useM } from "../i18n";
import { formatDay } from "../lib/dates";
import { lengthOf, Markdown } from "../shell/markdown";
import { Section } from "../shell/section";
import { useCopy } from "../shell/use-copy";
import type { Source, SourceDetail } from "./sources-queries";
import { type Step, useExchange } from "./use-exchange";

type Ask = NonNullable<SourceDetail["ask"]>[number];

export function hintOf(kind: Source["kind"], product: string): string {
  return kind === "app"
    ? m.sources_ask_hint_app({ product })
    : m.sources_ask_hint_data({ product });
}

function Call({
  ask,
  source,
  product,
  step,
}: {
  ask: Ask;
  source: Source;
  product: string;
  step: Step;
}) {
  const t = useM();
  const { sample } = ask;
  const empty =
    sample !== undefined &&
    (sample.body === null ||
      (typeof sample.body === "object" &&
        Object.keys(sample.body).length === 0));
  const calling = step === 2;
  const title = (
    <TraceLine {...(calling ? { status: "running" as const } : {})}>
      <TraceIcon>
        <Wrench />
      </TraceIcon>
      <TraceTitle>
        {calling
          ? t.sources_ask_calling()
          : sample === undefined
            ? t.sources_ask_calls()
            : t.sources_ask_used({ product })}{" "}
        {source.name}/{ask.operation}
      </TraceTitle>
    </TraceLine>
  );
  return (
    <Trace
      className={
        step >= 2
          ? "animate-in duration-300 fade-in slide-in-from-left-2 motion-reduce:animate-none"
          : "opacity-0"
      }
    >
      {sample === undefined ? (
        title
      ) : (
        <TraceCollapsible>
          <TraceCollapsibleTrigger disabled={step < 3}>
            {title}
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="grid gap-2">
            <p className="font-mono text-xs break-words">
              {JSON.stringify(sample.input)}
            </p>
            {empty ? (
              <p className="text-xs">{t.sources_ask_empty_body()}</p>
            ) : (
              <>
                <p className="text-xs">
                  {sample.recorded_at === undefined
                    ? t.sources_ask_sample_example()
                    : t.sources_ask_sample_recorded({
                        date: formatDay(sample.recorded_at),
                      })}
                </p>
                <section
                  // A region that scrolls must be reachable by keyboard.
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls
                  tabIndex={0}
                  aria-label={t.sources_ask_returned_aria()}
                  className="max-h-64 overflow-auto rounded-lg bg-muted/40 p-3"
                >
                  <pre className="font-mono text-xs whitespace-pre-wrap break-words text-foreground">
                    {JSON.stringify(sample.body, null, 2)}
                  </pre>
                </section>
              </>
            )}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      )}
    </Trace>
  );
}

const lengthOfReply = (ask: Ask): number =>
  ask.reply === undefined ? 0 : lengthOf(ask.reply);

function Exchange({
  ask,
  source,
  product,
  step,
  shown,
}: {
  ask: Ask;
  source: Source;
  product: string;
  step: Step;
  shown: number;
}) {
  const t = useM();
  const hint = hintOf(source.kind, product);
  const { copied, copy } = useCopy(`${ask.say} ${hint}`);
  return (
    <div className="grid gap-16">
      <Message
        align="end"
        className={
          step >= 1
            ? "origin-bottom-right animate-in duration-300 ease-out fade-in zoom-in-95 slide-in-from-bottom-6 motion-reduce:animate-none"
            : "opacity-0"
        }
      >
        <MessageContent>
          <Bubble align="end" variant="muted">
            <BubbleContent className="px-5 py-3.5">
              {ask.say} <span className="text-muted-foreground">{hint}</span>
            </BubbleContent>
          </Bubble>
          <MessageFooter>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t.sources_ask_copy_message({ say: ask.say })}
              onClick={copy}
            >
              {copied === "yes" ? <Check /> : <Copy />}
            </Button>
          </MessageFooter>
          {copied === "no" && (
            <p className="text-right text-sm text-destructive" role="alert">
              {t.shell_copy_failed()}
            </p>
          )}
        </MessageContent>
      </Message>
      <Message>
        <MessageContent className="gap-6">
          <Call ask={ask} source={source} product={product} step={step} />
          {ask.reply !== undefined && (
            <Markdown source={ask.reply} shown={shown} />
          )}
        </MessageContent>
      </Message>
    </div>
  );
}

function Conversation({
  source,
  ask,
  chosen,
  product,
  agent,
}: {
  source: Source;
  ask: readonly Ask[];
  chosen: number;
  product: string;
  agent: string | undefined;
}) {
  const t = useM();
  const ref = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const current = ask[chosen] ?? ask[0];
  const { step, shown, replay } = useExchange(
    ref,
    current === undefined ? 0 : lengthOfReply(current),
    chosen,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: it follows as more is said
  useEffect(() => {
    const element = chat.current;
    if (element !== null)
      element.scrollTop = step <= 1 ? 0 : element.scrollHeight;
  }, [step, shown]);
  return (
    <div
      ref={ref}
      className="grid w-full overflow-hidden rounded-xl border bg-card shadow-sm"
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b bg-muted/40 px-4 py-2.5">
        <span aria-hidden className="flex gap-2">
          <span className="size-3 rounded-full bg-destructive" />
          <span className="size-3 rounded-full bg-warning" />
          <span className="size-3 rounded-full bg-success" />
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {agent}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="justify-self-end"
          aria-label={t.sources_ask_replay()}
          onClick={replay}
        >
          <RotateCcw />
        </Button>
      </div>
      <div ref={chat} className="h-[34rem] overflow-y-auto px-12 py-10">
        {current !== undefined && (
          <Exchange
            ask={current}
            source={source}
            product={product}
            step={step}
            shown={shown}
          />
        )}
      </div>
    </div>
  );
}

export function AskCards({
  source,
  ask,
  usable,
  agent,
}: {
  source: Source;
  ask: SourceDetail["ask"];
  usable: boolean;
  agent: string | undefined;
}) {
  const t = useM();
  const { productName = DEFAULT_PRODUCT_NAME } = useConsoleOptions();
  const [chosen, setChosen] = useState(0);
  if (ask === undefined || ask.length === 0) return null;
  const into = agent ?? t.sources_ask_default_agent();
  return (
    <Section title={t.sources_ask_heading()}>
      <p className="text-sm text-muted-foreground">
        {usable
          ? t.sources_ask_usable({ agent: into })
          : source.kind === "app"
            ? t.sources_ask_unusable_app({ title: source.title, agent: into })
            : t.sources_ask_unusable_data({ title: source.title, agent: into })}
      </p>
      {ask.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {ask.map((one, index) => (
            <Button
              key={one.say}
              variant={index === chosen ? "secondary" : "outline"}
              size="sm"
              aria-pressed={index === chosen}
              title={one.say}
              className="max-w-64"
              onClick={() => setChosen(index)}
            >
              <span className="truncate">{one.say}</span>
            </Button>
          ))}
        </div>
      )}
      <Conversation
        source={source}
        ask={ask}
        chosen={chosen}
        product={productName}
        agent={agent}
      />
      <p className="text-xs text-muted-foreground">
        {t.sources_ask_disclaimer()}
      </p>
    </Section>
  );
}
