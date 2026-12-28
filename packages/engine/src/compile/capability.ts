import { Result } from "effect";
import type {
  Capability,
  CapabilityDefinition,
} from "../definition/definition";
import { CAPABILITY_ID_PATTERN, decodeCapabilityId } from "../definition/ids";
import { cloneJson, jsonProblem } from "../request/input";
import { schemaProblems, schemaValidator } from "../request/schema";
import { checkCapabilityMeta, checkExamples } from "./meta";
import { checkSchema } from "./schema-check";

/** Two or more lower-case words or numbers separated by dots: never one, which is a provider's shape. */
export const CAPABILITY_NAME = CAPABILITY_ID_PATTERN;

/** Fast path for shipped capabilities already validated in full by tests. */
export function compileTrustedCapability(
  definition: CapabilityDefinition,
): Capability {
  const decodedName = decodeCapabilityId(definition.name);
  if (Result.isFailure(decodedName))
    throw new Error(
      "A capability is named in two or more lower-case words separated by dots",
    );
  return {
    name: decodedName.success,
    meta: definition.meta,
    input: definition.input,
    output: definition.output,
    examples: definition.examples,
  };
}

/**
 * Validates one capability and returns it as plain JSON data. A capability is what agents ask for,
 * so what it takes and gives has to be exact: nothing may be passed that it does not name, and every
 * example is an input it accepts.
 */
export function compileCapability(
  definition: CapabilityDefinition,
): Capability {
  if (jsonProblem(definition))
    throw new Error("Definitions must contain only JSON data");
  const given = cloneJson(definition);
  const decodedName = decodeCapabilityId(given.name);
  if (Result.isFailure(decodedName))
    throw new Error(
      "A capability is named in two or more lower-case words separated by dots",
    );
  const meta = checkCapabilityMeta(given.meta);
  const input = checkShape(given.input, "input");
  if (input.additionalProperties !== false)
    throw new Error("A capability input accepts no fields it does not name");
  const output = checkShape(given.output, "output");
  const required = Array.isArray(output.required) ? output.required : [];
  if (required.length === 0)
    throw new Error("A capability output says what it always gives");
  for (const field of required)
    if (typeof field !== "string" || !Object.hasOwn(output.properties, field))
      throw new Error("A capability output requires only fields it has");
  const examples = checkExamples(given.examples);
  if (examples === undefined)
    throw new Error(
      "A capability has an example, for those who serve it to meet",
    );
  const validator = schemaValidator(input);
  for (const example of examples) {
    const problems = schemaProblems(validator, example.input);
    if (problems.length > 0)
      throw new Error(
        `An example of ${given.name} is not accepted: ${problems.map((one) => `${one.at} ${one.problem}`).join("; ")}`,
      );
  }
  return { name: decodedName.success, meta, input, output, examples };
}

function checkShape(
  schema: CapabilityDefinition["input"],
  what: string,
): CapabilityDefinition["input"] {
  if (
    schema === null ||
    typeof schema !== "object" ||
    schema.type !== "object" ||
    schema.properties === null ||
    typeof schema.properties !== "object" ||
    Array.isArray(schema.properties) ||
    Object.keys(schema.properties).length === 0
  )
    throw new Error(`A capability ${what} is an object with properties`);
  checkSchema(schema);
  return schema;
}
