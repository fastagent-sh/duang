import { Schema } from "effect";
import { connectionName } from "./name";

// Exactly one change per request, so a request is never half applied.
export const connectionBody = Schema.Union([
  Schema.Struct({ name: connectionName }),
  Schema.Struct({ default: Schema.Literal(true) }),
]);
