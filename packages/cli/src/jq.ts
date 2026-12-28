import { UsageError } from "./errors";

type Json = unknown;

// A step of a path: what is done to each value that comes into it, which gives none or more.
type Step = (value: Json) => Json[];

const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

/**
 * Selects from a result with the part of jq that scripts use to pick a field out: `.`, `.a.b`,
 * `.a[0]`, `.a[]`, `.["a b"]`, `?` after any of them, `|`, and the functions `length` and
 * `keys`. It runs no code and has no variables, so the expression cannot do more than select.
 * Anything else is a usage error, said before the command runs.
 */
export function compileSelector(expression: string): (value: Json) => Json[] {
  const stages = splitPipes(expression).map((stage) => {
    try {
      return compileStage(stage.trim());
    } catch (error) {
      // What jq does beyond selecting is jq's: the answer goes to it as JSON.
      if (error instanceof UsageError)
        throw new UsageError(
          `${error.message}. --jq selects only: .a.b, .a[0], .a[], .["a b"], ? after any of them, |, length and keys. For the rest of jq, have the answer written as JSON and give it to jq: --json | jq '${expression.replaceAll("'", "'\\''")}'`,
        );
      throw error;
    }
  });
  return (value) =>
    stages.reduce<Json[]>(
      (values, stage) => values.flatMap((one) => stage(one)),
      [value],
    );
}

function splitPipes(expression: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let index = 0; index < expression.length; index++) {
    const char = expression[index];
    if (quoted) {
      if (char === "\\") index++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "[") depth++;
    else if (char === "]") depth--;
    else if (char === "|" && depth === 0) {
      parts.push(expression.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(expression.slice(start));
  return parts;
}

function compileStage(stage: string): Step {
  if (stage === "length")
    return (value) => {
      if (typeof value === "string") return [Array.from(value).length];
      if (Array.isArray(value)) return [value.length];
      if (value !== null && typeof value === "object")
        return [Object.keys(value).length];
      if (value === null) return [0];
      if (typeof value === "number") return [Math.abs(value)];
      throw new UsageError("length of this value is not defined");
    };
  if (stage === "keys")
    return (value) => {
      if (Array.isArray(value)) return [value.map((_, index) => index)];
      if (value !== null && typeof value === "object")
        return [Object.keys(value).sort()];
      throw new UsageError("keys of this value is not defined");
    };
  if (!stage.startsWith("."))
    throw new UsageError(`The selector does not understand “${stage}”`);
  const steps: Step[] = [];
  let at = 1;
  if (stage === ".") return (value) => [value];
  // A name straight after the dot, or a bracket.
  while (at < stage.length) {
    const rest = stage.slice(at);
    let step: Step;
    if (rest.startsWith("[")) {
      const close = closing(rest);
      step = bracket(rest.slice(1, close).trim());
      at += close + 1;
    } else {
      const name = NAME.exec(rest)?.[0];
      if (name === undefined)
        throw new UsageError(`The selector does not understand “${stage}”`);
      step = field(name);
      at += name.length;
    }
    if (stage[at] === "?") {
      step = optional(step);
      at++;
    }
    steps.push(step);
    if (stage[at] === ".") at++;
    else if (at < stage.length && stage[at] !== "[")
      throw new UsageError(`The selector does not understand “${stage}”`);
  }
  return (value) =>
    steps.reduce<Json[]>(
      (values, step) => values.flatMap((one) => step(one)),
      [value],
    );
}

/** Where the bracket that opens `text` is closed, past any string in it. */
function closing(text: string): number {
  let quoted = false;
  for (let index = 1; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === "\\") index++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "]") return index;
  }
  throw new UsageError("A bracket in the selector is not closed");
}

function field(name: string): Step {
  return (value) => {
    if (value === null) return [null];
    if (typeof value !== "object" || Array.isArray(value))
      throw new UsageError(`Cannot take .${name} of this value`);
    return [
      Object.hasOwn(value, name) ? (value as Record<string, Json>)[name] : null,
    ];
  };
}

function bracket(inside: string): Step {
  if (inside === "") return iterate;
  if (inside.startsWith('"')) {
    let name: unknown;
    try {
      name = JSON.parse(inside);
    } catch {
      throw new UsageError("A name in the selector is not a string");
    }
    if (typeof name !== "string")
      throw new UsageError("A name in the selector is not a string");
    return field(name);
  }
  if (/^-?[0-9]+$/.test(inside)) {
    const index = Number(inside);
    return (value) => {
      if (value === null) return [null];
      if (!Array.isArray(value))
        throw new UsageError("Cannot take an index of this value");
      return [value.at(index) ?? null];
    };
  }
  throw new UsageError(`The selector does not understand [${inside}]`);
}

const iterate: Step = (value) => {
  if (Array.isArray(value)) return value;
  if (value !== null && typeof value === "object") return Object.values(value);
  throw new UsageError("Cannot iterate over this value");
};

function optional(step: Step): Step {
  return (value) => {
    try {
      return step(value);
    } catch (error) {
      if (error instanceof UsageError) return [];
      throw error;
    }
  };
}

/** How a selected value is written: a string as it is, anything else as JSON, one to a line. */
export function written(values: readonly Json[]): string {
  return values
    .map((value) => (typeof value === "string" ? value : JSON.stringify(value)))
    .map((line) => `${line}\n`)
    .join("");
}
