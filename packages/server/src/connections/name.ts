import { Result, Schema } from "effect";
import { boundedName } from "../lib/bounded-name";
import { ConnectionError } from "./error";

export const CONNECTION_NAME_MAX = 64;

export const connectionName = boundedName(CONNECTION_NAME_MAX);

export function checkedConnectionName(value: unknown): string {
  const result = Schema.decodeUnknownResult(connectionName)(value);
  if (Result.isFailure(result))
    throw new ConnectionError({ code: "invalid_name" });
  return result.success;
}
