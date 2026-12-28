import type { Injection } from "@duang-ai/api/management";

export type { Injection };

/** Where a provider takes its secret, as a person chooses it. */
export type Placement = Injection["in"];

/** What the form holds for each way: the two things it asks for. */
export interface Placed {
  readonly placement: Placement;
  /** A header, parameter or field name; for Basic, the username template. */
  readonly first: string;
  /** The value template; for Basic, the password template. */
  readonly second: string;
}

/** What most APIs that take the secret this way expect, for the form to start from. */
export const STARTING: Record<Placement, Placed> = {
  header: {
    placement: "header",
    first: "Authorization",
    second: "Bearer {key}",
  },
  query: { placement: "query", first: "api_key", second: "{key}" },
  basic: { placement: "basic", first: "{username}", second: "{password}" },
  body: { placement: "body", first: "api_key", second: "{key}" },
};

export function injectionOf(placed: Placed): Injection {
  return placed.placement === "basic"
    ? { in: "basic", username: placed.first, password: placed.second }
    : { in: placed.placement, name: placed.first, value: placed.second };
}

/**
 * The parts of the secret a connection will ask for: every `{name}` the templates use, in the
 * order they first appear. The server takes a single `{key}` by default, so that is not said.
 */
export function fieldsOf(
  injections: readonly Injection[],
): string[] | undefined {
  const fields: string[] = [];
  for (const injection of injections) {
    const templates =
      injection.in === "basic"
        ? [injection.username, injection.password]
        : [injection.value];
    for (const template of templates)
      for (const [, field] of template.matchAll(/\{([^{}]*)\}/g))
        if (field !== undefined && !fields.includes(field)) fields.push(field);
  }
  return fields.length === 1 && fields[0] === "key" ? undefined : fields;
}

/** Where the secret goes, as a line a person reads. */
export function describeInjection(injection: Injection): string {
  switch (injection.in) {
    case "header":
      return `Header ${injection.name}: ${injection.value}`;
    case "query":
      return `Query ?${injection.name}=${injection.value}`;
    case "body":
      return `Body field ${injection.name}: ${injection.value}`;
    case "basic":
      return `Basic ${injection.username} : ${injection.password}`;
  }
}
