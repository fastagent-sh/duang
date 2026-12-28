import { type RefObject, useEffect, useState } from "react";

/** How long the chat is empty, how long the message is shown before the agent calls, and how long the call runs. */
const START_MS = 500;
const SENT_MS = 1400;
const CALLING_MS = 2400;
/** How much of the answer comes, and how often, as it streams. */
const CHARS = 4;
const STREAM_MS = 25;

/** Where an exchange is: waiting to be seen, sent, calling, or answering. */
export type Step = 0 | 1 | 2 | 3;

const reducesMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * An exchange as it plays: the message is sent, the agent calls, the agent answers as it streams.
 * It starts when it is first seen, and again when `which` is another one or when it is played
 * again. A person who asks for less motion is shown it as it ends.
 */
export function useExchange(
  ref: RefObject<Element | null>,
  /** How long the answer is, in characters. */
  length: number,
  /** Which of the exchanges is playing. */
  which: number,
): { step: Step; shown: number; replay(): void } {
  const [seen, setSeen] = useState(false);
  const [round, setRound] = useState(0);
  const [step, setStep] = useState<Step>(0);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  // `which` and `round` are what start it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: they restart the exchange
  useEffect(() => {
    if (!seen) return;
    if (reducesMotion()) {
      setStep(3);
      setShown(length);
      return;
    }
    // It is empty first, so that what is sent is seen to come.
    setStep(0);
    setShown(0);
    const sent = setTimeout(() => setStep(1), START_MS);
    const calling = setTimeout(() => setStep(2), START_MS + SENT_MS);
    const answering = setTimeout(
      () => setStep(3),
      START_MS + SENT_MS + CALLING_MS,
    );
    return () => {
      clearTimeout(sent);
      clearTimeout(calling);
      clearTimeout(answering);
    };
  }, [seen, round, which, length]);

  useEffect(() => {
    if (step !== 3 || shown >= length) return;
    const next = setTimeout(
      () => setShown(Math.min(length, shown + CHARS)),
      STREAM_MS,
    );
    return () => clearTimeout(next);
  }, [step, shown, length]);

  return { step, shown, replay: () => setRound(round + 1) };
}
