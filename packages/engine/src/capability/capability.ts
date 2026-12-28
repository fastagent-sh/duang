import {
  type Capability,
  type Catalog,
  Declined,
  type Fields,
  type InputData,
  type Json,
  type JsonOut,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";
import { type InputFieldError, validateInput } from "../request/input";
import { inputData, present as json } from "../request/request";
import { schemaProblems, schemaValidator } from "../request/schema";

export type CapabilityInputCheck =
  | { readonly kind: "valid"; readonly input: Readonly<Record<string, Json>> }
  | {
      readonly kind: "invalid_input";
      readonly fields: readonly InputFieldError[];
    };

/** Checks what was asked of a capability against what it takes. */
export function checkCapabilityInput(
  capability: Capability,
  value: unknown,
): CapabilityInputCheck {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return {
      kind: "invalid_input",
      fields: [{ at: "", problem: "must be an object" }],
    };
  const fields = schemaProblems(schemaValidator(capability.input), value);
  return fields.length > 0
    ? { kind: "invalid_input", fields }
    : { kind: "valid", input: structuredClone(value) as Record<string, Json> };
}

/** A field that comes out null or undefined is a field the source did not have: it is left out. */
function present(
  fields: Readonly<Record<string, JsonOut>>,
): Record<string, Json> {
  return json(
    Object.fromEntries(
      Object.entries(fields).filter(
        ([, value]) => value !== null && value !== undefined,
      ),
    ),
  ) as Record<string, Json>;
}

function served(operation: Operation): NonNullable<Operation["capability"]> {
  if (operation.capability === undefined)
    throw new Error(`${operation.id} serves no capability`);
  return operation.capability;
}

/** The input of the operation, made from the capability's input; or its decline, for a question it does not answer. */
export function operationInputOf(
  operation: Operation,
  asked: Fields,
): InputData | Declined {
  const { input } = served(operation);
  const given = runDefinition(`The capability input of ${operation.id}`, () =>
    input(asked),
  );
  return given instanceof Declined ? given : inputData(given);
}

/** The output of the capability, made from the capability's input and what the provider answered. */
export function capabilityOutputOf(
  operation: Operation,
  asked: Readonly<Record<string, Json>>,
  response: ProviderResponse,
): Record<string, Json> {
  const { output } = served(operation);
  return present(
    runDefinition(`The capability output of ${operation.id}`, () =>
      output({ input: asked, response }),
    ),
  );
}

/** Whether an output is what the capability promises. A problem here is the definition's, not the caller's. */
export function capabilityOutputProblems(
  capability: Capability,
  output: unknown,
): InputFieldError[] {
  return schemaProblems(schemaValidator(capability.output), output);
}

/**
 * Runs the examples of each capability through the operations that serve it, and refuses a catalog
 * in which an operation that answers one does not make an input it takes, an example no operation
 * answers, or an operation that answers none, which would never be tried. Done where the catalog
 * is built, so a mapping that cannot work never reaches a call.
 */
export function verifyCapabilities(catalog: Catalog): void {
  for (const capability of catalog.capabilities) {
    const serving = catalog.serving(capability.name);
    if (serving.length === 0) continue;
    // answers[i][j]: whether the i-th operation answers the j-th example.
    const answers = serving.map((operation) =>
      capability.examples.map((example) => {
        const given = operationInputOf(operation, example.input);
        if (given instanceof Declined) {
          // What it says the question is wrong in has to be a field the capability takes. Only an
          // example that makes it decline shows this.
          if (
            given.field !== undefined &&
            !Object.hasOwn(capability.input.properties, given.field)
          )
            throw new Error(
              `${operation.id} declines for ${given.field}, which ${capability.name} does not take`,
            );
          return false;
        }
        const checked = validateInput(operation, given);
        if (checked.kind !== "valid")
          throw new Error(
            `${operation.id} does not take an example of ${capability.name}: ${checked.fields.map((one) => `${one.at} ${one.problem}`).join("; ")}`,
          );
        return true;
      }),
    );
    capability.examples.forEach((_, j) => {
      if (!answers.some((row) => row[j]))
        throw new Error(
          `No operation that serves ${capability.name} answers its example ${j + 1}`,
        );
    });
    serving.forEach((operation, i) => {
      if (!answers[i]?.includes(true))
        throw new Error(
          `${operation.id} answers no example of ${capability.name}`,
        );
    });
  }
}
