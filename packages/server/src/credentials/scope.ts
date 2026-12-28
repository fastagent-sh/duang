import type { ResolvedProvider } from "../providers/directory";

/**
 * What a secret is sealed together with, so that a definition changed afterwards cannot make the
 * credential service send it somewhere its owner never named.
 *
 * Only a definition read from the database needs it: whoever can write that table could otherwise
 * move a team's key to their own host, or place it in a request body that a service publishes.
 * What moves a secret is the set of addresses it may go to and where each part is put. The parts a
 * secret is made of are not included, since changing them cannot send it anywhere (a template that
 * names a part the secret lacks fails to build), nor are operations, prices or default headers.
 *
 * A definition shipped with the server is the server's own code, and a supplier that legitimately
 * changes where it wants its key does not make the key worthless, so there is nothing to bind.
 */
export async function scopeOf({
  provider,
  source,
}: ResolvedProvider): Promise<string> {
  // A secret stored for a catalog definition does not open for a custom one of the same name, and
  // the other way round, because the two scopes are never equal. The value is stored with every
  // sealed secret, so it keeps the word it was first written with.
  if (source === "catalog") return "deployment";
  const canonical = JSON.stringify(
    sorted({
      // The addresses are a set: nothing depends on which is listed first.
      hosts: [...provider.hosts].sort(),
      inject: provider.auth?.inject ?? [],
    }),
  );
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

// A definition read back from a database may list an object's keys in another order than the one
// it was written in, and that must not look like a change.
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, inner]) => [key, sorted(inner)]),
  );
}
