import type { JsonSchemaType } from "@modelcontextprotocol/server";

type Schema = Record<string, unknown>;

/** The schemas of the public contract, by the name they have there. */
export type Components = Readonly<Record<string, Schema>>;

const REF = /^#\/components\/schemas\/(.+)$/;

/**
 * One schema of the contract that stands alone: every schema it refers to, and the ones those
 * refer to, are moved under `$defs`, and the references point there. What an agent is told a tool
 * takes and gives is the contract's own, not a second description of it.
 */
export function standalone(
  components: Components,
  schema: Schema,
): JsonSchemaType {
  const used = new Map<string, Schema>();
  const rewritten = rewrite(schema, components, used);
  return {
    ...rewritten,
    ...(used.size === 0 ? {} : { $defs: Object.fromEntries(used) }),
  } as JsonSchemaType;
}

function rewrite(
  value: unknown,
  components: Components,
  used: Map<string, Schema>,
): Schema {
  return walk(value, components, used) as Schema;
}

function walk(
  value: unknown,
  components: Components,
  used: Map<string, Schema>,
): unknown {
  if (Array.isArray(value))
    return value.map((item) => walk(item, components, used));
  if (value === null || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const name =
      key === "$ref" && typeof item === "string"
        ? REF.exec(item)?.[1]
        : undefined;
    if (name === undefined) {
      result[key] = walk(item, components, used);
      continue;
    }
    const target = components[name];
    if (target === undefined)
      throw new Error(`The contract has no schema ${name}`);
    result.$ref = `#/$defs/${name}`;
    if (!used.has(name)) {
      // Reserved first, so that a schema that refers to itself is not walked for ever.
      used.set(name, {});
      used.set(name, rewrite(target, components, used));
    }
  }
  return result;
}
