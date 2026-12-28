import { Schema } from "effect";

/** A single line of text that is not blank, for names people give things. */
export const boundedName = (max: number) =>
  Schema.Trim.check(
    Schema.isBetweenLength(1, max),
    Schema.isPattern(/^[^\p{Cc}]*$/u),
  );
