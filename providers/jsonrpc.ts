import type {
  InputSchema,
  Json,
  JsonSchema,
} from "@duang-ai/engine/definition";
import { parameters } from "./input";

/** The body of a JSON-RPC 2.0 request of a method, with its parameters. */
export function jsonrpc(method: string, params: Json): Json {
  return { jsonrpc: "2.0", id: 1, method, params };
}

/** The input of an operation that is a method of a JSON-RPC endpoint: its body, with its parameters. */
export function jsonrpcInput(method: string, params: JsonSchema): InputSchema {
  return parameters({
    body: {
      type: "object",
      properties: {
        jsonrpc: { const: "2.0" },
        id: { type: ["integer", "string"] },
        method: { const: method },
        params,
      },
      required: ["jsonrpc", "id", "method"],
    },
  });
}
