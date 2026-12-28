import type { Operation } from "../definition/definition";
import { CAPABILITY_NAME } from "./capability";

/**
 * Checks what an operation says about the capability it serves, as far as the operation alone
 * shows. What the capability is, and that its examples become an input the operation takes, is checked where
 * the catalog is built.
 */
export function checkServes(operation: Operation): void {
  const { capability: served } = operation;
  if (served === undefined) return;
  const what = `${operation.id} serves a capability`;
  if (served === null || typeof served !== "object" || Array.isArray(served))
    throw new Error(`${what} is an object`);
  for (const key of Object.keys(served))
    if (!["name", "input", "output"].includes(key))
      throw new Error(`Unknown field ${key}: ${what}`);
  if (typeof served.name !== "string" || !CAPABILITY_NAME.test(served.name))
    throw new Error(
      `${what} that has a name of two or more lower-case words separated by dots`,
    );
  if (operation.effect !== "read") throw new Error(`${what}, so it only reads`);
  if (operation.noResult === undefined)
    throw new Error(`${what}, so it says what finding nothing looks like`);
  for (const part of ["input", "output"] as const)
    if (typeof served[part] !== "function")
      throw new Error(`${what}: ${part} is a function`);
}
