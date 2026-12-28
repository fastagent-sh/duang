/** One thing an operation takes or gives, as a person reads it. */
export interface Field {
  readonly name: string;
  /** `text`, `number`, a list of them, or the values it may be. */
  readonly type: string;
  readonly required: boolean;
  readonly description: string | undefined;
}

type Schema = { readonly [key: string]: unknown };

const isSchema = (value: unknown): value is Schema =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const WORDS: Record<string, string> = {
  string: "text",
  integer: "whole number",
  number: "number",
  boolean: "yes or no",
  object: "object",
  array: "list",
  null: "nothing",
};

/** What kind of value a schema says, in words: the values it allows when it lists them. */
export function typeOf(schema: unknown): string {
  if (!isSchema(schema)) return "anything";
  if (Array.isArray(schema.enum))
    return schema.enum.map((one) => JSON.stringify(one)).join(", ");
  const type = schema.type;
  const kinds = (Array.isArray(type) ? type : [type])
    .filter((one): one is string => typeof one === "string")
    .filter((one) => one !== "null");
  if (kinds.length === 0) return "anything";
  return kinds
    .map((kind) =>
      kind === "array" && isSchema(schema.items)
        ? `list of ${typeOf(schema.items)}`
        : (WORDS[kind] ?? kind),
    )
    .join(" or ");
}

/** The fields of an object schema, in the order it names them. A schema that is not an object has none. */
export function fieldsOf(schema: unknown): Field[] {
  if (!isSchema(schema) || !isSchema(schema.properties)) return [];
  const required = Array.isArray(schema.required) ? schema.required : [];
  return Object.entries(schema.properties).map(([name, field]) => ({
    name,
    type: typeOf(field),
    required: required.includes(name),
    description:
      isSchema(field) && typeof field.description === "string"
        ? field.description
        : undefined,
  }));
}

const PLACES = {
  path: "path",
  query: "query",
  headers: "header",
  body: "body",
};

/**
 * The parameters of an operation, from its input schema: those of its path, query, headers and
 * body, each with where it goes. A body that is not an object of fields is one parameter.
 */
export function parametersOf(schema: unknown): Field[] {
  if (!isSchema(schema) || !isSchema(schema.properties)) return [];
  const { properties } = schema;
  const required = Array.isArray(schema.required) ? schema.required : [];
  return Object.entries(PLACES).flatMap(([part, place]) => {
    const given = properties[part];
    if (given === undefined) return [];
    const inner = fieldsOf(given);
    if (inner.length === 0)
      return [
        {
          name: part,
          type: typeOf(given),
          required: required.includes(part),
          description: undefined,
        },
      ];
    return inner.map((field) => ({
      ...field,
      type: `${field.type}, in the ${place}`,
      required: field.required && required.includes(part),
    }));
  });
}
