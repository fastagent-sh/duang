import { readGraphqlDocument } from "../compile/graphql";
import type { Json } from "../definition/definition";

/** The kind and the one field at the top of a GraphQL request's document, if it has one and only one. */
export function graphqlOf(
  body: Json | undefined,
): { kind: "query" | "mutation"; field: string } | undefined {
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return undefined;
  const { query } = body as { readonly [key: string]: Json };
  if (typeof query !== "string") return undefined;
  try {
    const { kind, fields } = readGraphqlDocument(query);
    const [field] = fields;
    return fields.length === 1 && field !== undefined
      ? { kind, field }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The method a JSON-RPC 2.0 request's body calls. */
export function jsonrpcMethodOf(body: Json | undefined): string | undefined {
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return undefined;
  const { jsonrpc, method } = body as { readonly [key: string]: Json };
  return jsonrpc === "2.0" && typeof method === "string" ? method : undefined;
}
