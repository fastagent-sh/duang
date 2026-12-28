import { type Schema, Validator } from "@cfworker/json-schema";

/** Checks values against the named schemas of a contract, which is an OpenAPI document. */
export function contractValidator<Name extends string>(contract: {
  readonly components?: unknown;
}): (name: Name, value: unknown) => ReturnType<Validator["validate"]> {
  const validators = new Map<Name, Validator>();
  return (name, value) => {
    let validator = validators.get(name);
    if (!validator) {
      validator = new Validator(
        {
          $ref: `#/components/schemas/${name}`,
          components: structuredClone(contract.components),
        } as Schema,
        "2020-12",
        false,
      );
      validators.set(name, validator);
    }
    return validator.validate(value);
  };
}
