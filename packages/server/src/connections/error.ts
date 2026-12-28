import { Schema } from "effect";

export const ConnectionErrorCodeSchema = Schema.Literals([
  "not_found",
  "invalid_name",
  /** The connection link was used or has expired. */
  "gone",
  "unknown_provider",
  /** What was pasted does not fit the provider's credential. */
  "invalid_secret",
]);
export type ConnectionErrorCode = typeof ConnectionErrorCodeSchema.Type;

/**
 * A request the connection operations cannot carry out. A connection of another team is
 * `not_found`, the same as one that never existed.
 */
export class ConnectionError extends Schema.TaggedError<
  ConnectionError,
  { readonly brand: unique symbol }
>()("ConnectionError", {
  code: ConnectionErrorCodeSchema,
}) {
  override get message(): string {
    return this.code;
  }
}
