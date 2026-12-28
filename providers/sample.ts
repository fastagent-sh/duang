import type { InputData, Json, ProviderAsk } from "@duang-ai/engine/definition";

/** A recorded response, as `record.ts` of a provider writes it. */
interface Fixture {
  readonly recorded_at: string;
  readonly input: InputData;
  readonly response: { readonly body: unknown };
}

/** How many of a list are kept, and how many characters of a text. */
const ENTRIES = 3;
const TEXT = 160;

function cut(value: unknown): Json {
  if (Array.isArray(value)) return value.slice(0, ENTRIES).map(cut);
  if (typeof value === "string")
    return value.length > TEXT ? `${value.slice(0, TEXT)}…` : value;
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [key, cut(one)]),
    );
  return value as Json;
}

/**
 * What a provider's recorded response shows of what it gives: the same shape, with each list cut
 * to its first entries and each long text shortened, so that it is read and not scrolled. It is
 * the provider's answer as it was recorded, and nothing is added to it.
 */
export function sampleOf(
  fixture: Fixture,
  /** The parts of the answer to show, when it has many that are not what was asked for. */
  only?: readonly string[],
): NonNullable<ProviderAsk["sample"]> {
  const body = fixture.response.body;
  const kept =
    only === undefined || typeof body !== "object" || body === null
      ? body
      : Object.fromEntries(
          Object.entries(body).filter(([key]) => only.includes(key)),
        );
  return {
    recorded_at: fixture.recorded_at,
    input: fixture.input,
    body: cut(kept),
  };
}
