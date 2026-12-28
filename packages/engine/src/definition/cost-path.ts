/** One step of the path a cost is said at: a member's name, and whether it is an array of them. */
export interface CostStep {
  readonly name: string;
  /** `tasks[]`: the member is an array, and the path goes on in each of its elements. */
  readonly each: boolean;
}

/**
 * A cost's field as a path through the response body: member names joined by `.`, a name followed
 * by `[]` when it is an array whose elements the rest of the path goes on in. `costDollars` is a
 * member of the body, `meta.cost_usd` a member of its `meta`, and `tasks[].cost` the `cost` of
 * each of its `tasks`.
 */
export function costPath(path: string): readonly CostStep[] {
  const steps = path.split(".").map((part): CostStep => {
    const each = part.endsWith("[]");
    const name = each ? part.slice(0, -2) : part;
    if (!/^[^.[\]]+$/.test(name))
      throw new Error(
        `A cost's field is a path such as meta.cost_usd: ${path}`,
      );
    return { name, each };
  });
  if (steps.at(-1)?.each === true)
    throw new Error(`A cost's field ends in a member, not an array: ${path}`);
  return steps;
}
