/** What a definition's GraphQL document is, as far as the rest of the definition depends on it. */
export interface GraphqlDocument {
  readonly kind: "query" | "mutation";
  /** The variables the operation declares, in order. */
  readonly variables: readonly string[];
  /**
   * The fields at the top of what it selects, in order, by their names and not their aliases. A
   * fragment there is `...`, since what it selects is not read.
   */
  readonly fields: readonly string[];
}

type Token =
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "punctuator"; readonly value: string }
  | { readonly kind: "value" };

const NAME = /[_A-Za-z][_0-9A-Za-z]*/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const STRING = /"(?:[^"\\\n\r]|\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4}))*"/y;
const BLOCK_STRING = /"""(?:[^"\\]|\\"""|\\(?!""")|"(?!""))*"""/y;
const IGNORED = /(?:[\s,\uFEFF]|#[^\n\r]*)+/y;

/**
 * Reads the document a GraphQL operation sends, so a definition that could not work is refused
 * when it is compiled: one that is not a single query or mutation, or whose variables are not the
 * ones its input fills in. It reads only what that takes, and the provider validates the rest.
 */
export function readGraphqlDocument(source: string): GraphqlDocument {
  if (typeof source !== "string" || source.trim() === "")
    throw new Error("A GraphQL document is text");
  const tokens = tokenize(source);
  let at = 0;
  const peek = () => tokens[at];
  const next = () => {
    const token = tokens[at++];
    if (token === undefined)
      throw new Error("The GraphQL document ends too early");
    return token;
  };
  const is = (token: Token | undefined, value: string) =>
    token !== undefined && token.kind !== "value" && token.value === value;
  const used = new Set<string>();
  // Skips a balanced block that starts at the next token, noting the variables used in it.
  const block = (open: string, close: string) => {
    if (!is(next(), open))
      throw new Error(`The GraphQL document lacks a ${open}`);
    let depth = 1;
    while (depth > 0) {
      const token = next();
      if (is(token, open)) depth++;
      else if (is(token, close)) depth--;
      else if (is(token, "$")) used.add(variableName(next()));
    }
  };
  // Reads a selection set, noting the fields at its top and the variables used anywhere in it.
  const selections = () => {
    if (!is(next(), "{")) throw new Error("The GraphQL document lacks a {");
    const fields: string[] = [];
    let depth = 1;
    let previous: Token | undefined;
    while (depth > 0) {
      const token = next();
      if (is(token, "{") || is(token, "(")) depth++;
      else if (is(token, "}") || is(token, ")")) depth--;
      else if (is(token, "$")) used.add(variableName(next()));
      else if (depth === 1 && is(token, "...")) fields.push("...");
      else if (
        depth === 1 &&
        token.kind === "name" &&
        !is(previous, "@") &&
        !is(previous, "...")
      ) {
        if (is(peek(), ":")) {
          next();
          const field = next();
          if (field.kind !== "name")
            throw new Error("A GraphQL alias names a field");
          fields.push(field.value);
        } else fields.push(token.value);
      }
      previous = token;
    }
    return fields;
  };
  let operation: GraphqlDocument | undefined;
  while (peek() !== undefined) {
    const start = next();
    if (is(start, "fragment")) {
      while (peek() !== undefined && !is(peek(), "{"))
        if (is(next(), "$")) used.add(variableName(next()));
      block("{", "}");
      continue;
    }
    let kind: GraphqlDocument["kind"];
    if (is(start, "{")) {
      at--;
      kind = "query";
    } else if (is(start, "query") || is(start, "mutation")) {
      kind = is(start, "query") ? "query" : "mutation";
    } else if (is(start, "subscription"))
      throw new Error("A GraphQL operation is a query or a mutation");
    else throw new Error("The GraphQL document has an unknown definition");
    if (operation !== undefined)
      throw new Error("A GraphQL document holds one operation");
    if (peek()?.kind === "name") next();
    const variables: string[] = [];
    if (is(peek(), "(")) {
      next();
      while (!is(peek(), ")")) {
        if (!is(next(), "$"))
          throw new Error("A GraphQL variable definition starts with $");
        const name = variableName(next());
        if (variables.includes(name))
          throw new Error(`The GraphQL variable $${name} is declared twice`);
        variables.push(name);
        if (!is(next(), ":"))
          throw new Error(`The GraphQL variable $${name} has no type`);
        // The type and any default, up to the next variable or the end of the list.
        let depth = 0;
        while (depth > 0 || !(is(peek(), "$") || is(peek(), ")"))) {
          const token = next();
          if (is(token, "[") || is(token, "{")) depth++;
          else if (is(token, "]") || is(token, "}")) depth--;
          else if (is(token, "$"))
            throw new Error("A GraphQL default value cannot be a variable");
        }
      }
      next();
    }
    while (peek() !== undefined && !is(peek(), "{"))
      if (is(next(), "$")) used.add(variableName(next()));
    operation = { kind, variables, fields: selections() };
  }
  if (operation === undefined)
    throw new Error("A GraphQL document holds one operation");
  for (const name of used)
    if (!operation.variables.includes(name))
      throw new Error(`The GraphQL variable $${name} is not declared`);
  return operation;
}

/**
 * The variable bound directly to `argument` on top-level `field` in a GraphQL query or mutation,
 * or `undefined` when the field is absent, does not bind that argument to a variable, or the
 * document cannot be read.
 */
export function graphqlArgumentVariable(
  source: string,
  field: string,
  argument: string,
): string | undefined {
  let tokens: Token[];
  try {
    readGraphqlDocument(source);
    tokens = tokenize(source);
  } catch {
    return undefined;
  }
  let at = 0;
  const peek = () => tokens[at];
  const next = () => tokens[at++];
  const is = (token: Token | undefined, value: string) =>
    token !== undefined && token.kind !== "value" && token.value === value;
  const skipBalanced = (open: string, close: string) => {
    next();
    let depth = 1;
    while (depth > 0 && at < tokens.length) {
      const token = next();
      if (is(token, open)) depth++;
      else if (is(token, close)) depth--;
    }
  };
  while (at < tokens.length) {
    const start = next();
    if (is(start, "fragment")) {
      while (at < tokens.length && !is(peek(), "{")) next();
      if (is(peek(), "{")) skipBalanced("{", "}");
      continue;
    }
    if (!is(start, "{")) {
      if (peek()?.kind === "name") next();
      if (is(peek(), "(")) skipBalanced("(", ")");
      while (at < tokens.length && !is(peek(), "{")) next();
    } else {
      at--;
    }
    if (!is(peek(), "{")) return undefined;
    next();
    while (at < tokens.length && !is(peek(), "}")) {
      const token = next();
      if (is(token, "...")) {
        if (peek()?.kind === "name" && !is(peek(), "on")) {
          next();
          while (is(peek(), "@")) {
            next();
            if (peek()?.kind === "name") next();
            if (is(peek(), "(")) skipBalanced("(", ")");
          }
        } else {
          while (at < tokens.length && !is(peek(), "{")) next();
          if (is(peek(), "{")) skipBalanced("{", "}");
        }
        continue;
      }
      if (token?.kind !== "name") continue;
      let fieldName = token.value;
      if (is(peek(), ":")) {
        next();
        const aliased = next();
        if (aliased?.kind !== "name") return undefined;
        fieldName = aliased.value;
      }
      if (is(peek(), "(")) {
        next();
        let parenDepth = 1;
        let braceDepth = 0;
        while (parenDepth > 0 && at < tokens.length) {
          const inner = next();
          if (is(inner, "(")) parenDepth++;
          else if (is(inner, ")")) parenDepth--;
          else if (is(inner, "{") || is(inner, "[")) braceDepth++;
          else if (is(inner, "}") || is(inner, "]")) braceDepth--;
          else if (
            fieldName === field &&
            parenDepth === 1 &&
            braceDepth === 0 &&
            inner?.kind === "name" &&
            inner.value === argument &&
            is(peek(), ":")
          ) {
            next();
            if (is(peek(), "$")) {
              next();
              const varToken = next();
              if (varToken?.kind === "name") return varToken.value;
            }
          }
        }
      }
      while (is(peek(), "@")) {
        next();
        if (peek()?.kind === "name") next();
        if (is(peek(), "(")) skipBalanced("(", ")");
      }
      if (is(peek(), "{")) skipBalanced("{", "}");
    }
    return undefined;
  }
  return undefined;
}

function variableName(token: Token): string {
  if (token.kind !== "name")
    throw new Error("A GraphQL variable is $ and a name");
  return token.value;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const sticky = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const match = pattern.exec(source);
    if (match === null) return undefined;
    at = pattern.lastIndex;
    return match[0];
  };
  while (at < source.length) {
    if (sticky(IGNORED) !== undefined) continue;
    if (source.startsWith("...", at)) {
      at += 3;
      tokens.push({ kind: "punctuator", value: "..." });
      continue;
    }
    const char = source[at] as string;
    if ("!$&()=:@[]{}|".includes(char)) {
      at++;
      tokens.push({ kind: "punctuator", value: char });
      continue;
    }
    const name = sticky(NAME);
    if (name !== undefined) {
      tokens.push({ kind: "name", value: name });
      continue;
    }
    // A string or number is a value, and what is inside a string is never a token.
    if (
      sticky(BLOCK_STRING) !== undefined ||
      sticky(STRING) !== undefined ||
      sticky(NUMBER) !== undefined
    ) {
      tokens.push({ kind: "value" });
      continue;
    }
    throw new Error(
      `The GraphQL document cannot be read at character ${at + 1}`,
    );
  }
  return tokens;
}
