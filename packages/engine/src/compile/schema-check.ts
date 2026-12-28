import {
  dereference,
  type Schema,
  schemaArrayKeyword,
  schemaKeyword,
  schemaMapKeyword,
  Validator,
} from "@cfworker/json-schema";
import type { JsonSchema } from "../definition/definition";
import { cloneJson } from "../request/input";
import applicator from "./meta-schema/meta/applicator.json";
import content from "./meta-schema/meta/content.json";
import core from "./meta-schema/meta/core.json";
import formats from "./meta-schema/meta/format-annotation.json";
import metadata from "./meta-schema/meta/meta-data.json";
import unevaluated from "./meta-schema/meta/unevaluated.json";
import validation from "./meta-schema/meta/validation.json";
import metaSchema from "./meta-schema/schema.json";

// Definition-time half of schema handling, used only when compiling definitions. A runtime that
// loads a compiled catalog never imports this module or the metaschemas.

// Standard metaschemas vendored from ajv@8.20.0/dist/refs/json-schema-2020-12.
// They are data, not Ajv code; the upstream license is retained beside them.
const vocabularies = [
  core,
  applicator,
  validation,
  unevaluated,
  formats,
  metadata,
  content,
];
const keywords = new Set(
  [metaSchema, ...vocabularies].flatMap((s) => Object.keys(s.properties)),
);
const unsupported = new Set([
  "$dynamicRef",
  "$dynamicAnchor",
  "$recursiveRef",
  "$recursiveAnchor",
  "$vocabulary",
]);
let meta: Validator | undefined;
function metaValidator(): Validator {
  if (meta === undefined) {
    meta = new Validator(cloneJson(metaSchema) as Schema, "2020-12", false);
    for (const vocabulary of vocabularies)
      meta.addSchema(cloneJson(vocabulary) as Schema);
  }
  return meta;
}

/** Throws unless the schema is valid, self-contained and safe to evaluate against any value. */
export function checkSchema(schema: JsonSchema): void {
  for (const node of schemaNodes(schema)) {
    // cfworker does not implement the metaschema's dynamic recursion. Applying the full
    // metaschema to every schema node also validates unused definitions and nested branches.
    if (!metaValidator().validate(node).valid)
      throw new Error("Invalid schema");
    if (typeof node === "boolean") continue;
    for (const key of Object.keys(node)) {
      if (!keywords.has(key) || unsupported.has(key))
        throw new Error(`Unsupported schema keyword: ${key}`);
    }
    if (node.$schema !== undefined && node.$schema !== metaSchema.$id)
      throw new Error("Unsupported schema dialect");
    // Unknown formats are annotations, as JSON Schema 2020-12 specifies.
    if (typeof node.pattern === "string") new RegExp(node.pattern, "u");
    if (node.patternProperties && typeof node.patternProperties === "object") {
      for (const pattern of Object.keys(node.patternProperties))
        new RegExp(pattern, "u");
    }
  }
  const owned = cloneJson(schema) as Schema;
  const lookup = dereference(owned);
  for (const node of Object.values(lookup)) {
    if (typeof node === "boolean") continue;
    if (
      node.__absolute_ref__ !== undefined &&
      !Object.hasOwn(lookup, node.__absolute_ref__)
    ) {
      // No addSchema/network resolver: a definition must carry every schema it references.
      throw new Error("Unresolved schema reference");
    }
  }
  rejectReferenceCycles(lookup);
}

function* schemaNodes(schema: JsonSchema): Generator<JsonSchema> {
  yield schema;
  if (typeof schema === "boolean") return;
  for (const [key, value] of Object.entries(schema)) {
    if (Object.hasOwn(schemaMapKeyword, key)) {
      for (const child of Object.values(value as Record<string, JsonSchema>))
        yield* schemaNodes(child);
    } else if (
      key !== "items" &&
      Object.hasOwn(schemaArrayKeyword, key) &&
      Array.isArray(value)
    ) {
      for (const child of value) yield* schemaNodes(child as JsonSchema);
    } else if (Object.hasOwn(schemaKeyword, key) || key === "contentSchema") {
      yield* schemaNodes(value as JsonSchema);
    } else if (key === "dependencies") {
      for (const child of Object.values(value as Record<string, JsonSchema>)) {
        if (!Array.isArray(child)) yield* schemaNodes(child);
      }
    }
  }
}

/**
 * A reference chain that returns to a schema without descending into the instance would recurse
 * forever for every input. Recursion through properties or items consumes the instance and stays valid.
 */
function rejectReferenceCycles(lookup: Record<string, Schema | boolean>): void {
  const state = new Map<Schema, "visiting" | "done">();
  const visit = (node: Schema): void => {
    if (state.get(node) === "done") return;
    if (state.get(node) === "visiting")
      throw new Error("Circular schema reference");
    state.set(node, "visiting");
    for (const next of sameInstance(node, lookup)) visit(next);
    state.set(node, "done");
  };
  for (const node of Object.values(lookup)) {
    if (typeof node !== "boolean") visit(node);
  }
}

function sameInstance(
  node: Schema,
  lookup: Record<string, Schema | boolean>,
): Schema[] {
  const found: (Schema | boolean | undefined)[] = [];
  if (typeof node.__absolute_ref__ === "string")
    found.push(lookup[node.__absolute_ref__]);
  for (const key of ["allOf", "anyOf", "oneOf"] as const)
    found.push(...(node[key] ?? []));
  found.push(node.not, node.if, node.then, node.else);
  found.push(...Object.values(node.dependentSchemas ?? {}));
  for (const dependency of Object.values(node.dependencies ?? {}))
    if (!Array.isArray(dependency)) found.push(dependency);
  return found.filter(
    (child): child is Schema =>
      child !== undefined && typeof child !== "boolean",
  );
}
