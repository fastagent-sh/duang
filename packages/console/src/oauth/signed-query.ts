/**
 * What the server signed of the address it sent the person to, and nothing the page added: the
 * server answers only for a request it can see it made itself, so this is what every answer of
 * these pages carries back. Undefined when the address is not one the server sent.
 */
export function signedQueryOf(search: string): string | undefined {
  const params = new URLSearchParams(search);
  if (!params.has("sig")) return undefined;
  const names = new Set(params.getAll("ba_param"));
  if (names.size === 0) return undefined;
  const signed = new URLSearchParams();
  for (const [name, value] of params)
    if (name === "sig" || name === "ba_param" || names.has(name))
      signed.append(name, value);
  return signed.toString();
}
