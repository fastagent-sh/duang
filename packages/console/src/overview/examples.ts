import type { Topic } from "../connections/topics";
import { hintOf } from "../sources/ask-cards";
import type { Source } from "../sources/sources-queries";
import { usable } from "./home";

/**
 * What to ask for, from the data the team's agents can use now: the first thing a source says a
 * person could ask it, one for each topic the sources are most about, in the order of the sources.
 * Each is the source's own, so the agent can answer it.
 */
export function examplesFor(
  sources: readonly Source[],
  product: string,
): { topic: Topic; text: string }[] {
  const seen = new Set<Topic>();
  const examples: { topic: Topic; text: string }[] = [];
  for (const source of sources) {
    const topic = source.topics?.[0];
    const ask = source.asks?.[0];
    if (
      source.kind !== "data" ||
      topic === undefined ||
      ask === undefined ||
      !usable(source) ||
      seen.has(topic)
    )
      continue;
    seen.add(topic);
    examples.push({ topic, text: `${ask} ${hintOf(source.kind, product)}` });
  }
  return examples;
}
