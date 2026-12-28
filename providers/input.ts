import type {
  Input,
  InputData,
  InputSchema,
  Json,
  JsonSchema,
} from "@duang-ai/engine/definition";

type Parameters = Readonly<Record<string, JsonSchema>>;

/**
 * An operation's input schema, from the parameters of each part of its request under the
 * provider's names: every path parameter is required, and of the query and the headers those that
 * `required` names. A body is required unless it is an object none of whose fields is.
 */
export function parameters(parts: {
  readonly path?: Parameters;
  readonly query?: Parameters;
  readonly headers?: Parameters;
  readonly body?: JsonSchema;
  readonly required?: readonly string[];
}): InputSchema {
  const required = parts.required ?? [];
  const properties: Record<string, JsonSchema> = {};
  const needed: string[] = [];
  if (parts.path !== undefined) {
    properties.path = {
      type: "object",
      properties: parts.path,
      required: Object.keys(parts.path),
      additionalProperties: false,
    };
    needed.push("path");
  }
  for (const part of ["query", "headers"] as const) {
    const given = parts[part];
    if (given === undefined) continue;
    const named = required.filter((name) => Object.hasOwn(given, name));
    properties[part] = {
      type: "object",
      properties: given,
      ...(named.length === 0 ? {} : { required: named }),
    };
    if (named.length > 0) needed.push(part);
  }
  const { body } = parts;
  if (body !== undefined) {
    properties.body = body;
    const optional =
      typeof body === "object" &&
      body.type === "object" &&
      !(Array.isArray(body.required) && body.required.length > 0);
    if (!optional) needed.push("body");
  }
  for (const name of required)
    if (
      !Object.hasOwn(parts.query ?? {}, name) &&
      !Object.hasOwn(parts.headers ?? {}, name)
    )
      throw new Error(`${name} is required, and is no parameter`);
  return {
    type: "object",
    properties,
    ...(needed.length === 0 ? {} : { required: needed }),
    additionalProperties: false,
  };
}

/** Where a generated operation's flat input goes: the query, the JSON body, or a list as the body. */
export type Place = "query" | "body" | "items";

/**
 * The input schema of an operation whose flat input of the provider's names all goes to one place:
 * the query, the JSON body, or the body as the list that is its `items` field.
 */
export function placed(flat: InputSchema, place: Place): InputSchema {
  const { additionalProperties: _, ...schema } = flat;
  if (place === "query")
    return parameters({
      query: flat.properties,
      required: (flat.required as readonly string[] | undefined) ?? [],
    });
  if (place === "body") return parameters({ body: schema });
  const items = flat.properties.items;
  if (items === undefined) throw new Error("A list body has its items");
  return parameters({ body: items });
}

/** An input of the flat form, where `placed` puts it. */
export function placedInput(
  flat: Readonly<Record<string, Json>>,
  place: Place,
): InputData {
  if (place === "query") return { query: flat };
  return { body: place === "items" ? (flat.items ?? []) : flat };
}

/** The fields of an input's JSON body, for a rule to read: none for a body that is not an object. */
export function bodyOf(input: Input): Readonly<Record<string, Json>> {
  const { body } = input;
  return body !== null && typeof body === "object" && !Array.isArray(body)
    ? (body as Readonly<Record<string, Json>>)
    : {};
}
