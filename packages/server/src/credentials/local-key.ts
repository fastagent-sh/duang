import type { KeyWrapper } from "./secret-store";

const KEY_ID = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * Keys held by the deployment itself, as `id:base64` entries separated by commas. The first seals
 * new data keys; the others only open what they sealed earlier, which is how a key is replaced.
 * A message names the variable and never a value.
 */
export async function localKeyWrapper(setting: string): Promise<KeyWrapper> {
  const keys = new Map<string, CryptoKey>();
  let current: string | undefined;
  for (const entry of setting.split(",")) {
    const [id, encoded, ...rest] = entry.trim().split(":");
    if (
      id === undefined ||
      !KEY_ID.test(id) ||
      encoded === undefined ||
      rest.length > 0
    )
      throw new Error("CREDENTIAL_KEYS must be id:base64 entries");
    if (keys.has(id)) throw new Error("CREDENTIAL_KEYS repeats a key id");
    const raw = fromBase64(encoded);
    if (raw?.length !== 32)
      throw new Error("CREDENTIAL_KEYS keys must be 32 bytes of base64");
    keys.set(
      id,
      await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
        "encrypt",
        "decrypt",
      ]),
    );
    current ??= id;
  }
  if (current === undefined) throw new Error("CREDENTIAL_KEYS is empty");
  const sealing = current;
  return {
    async wrap(key, context) {
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: context },
          keys.get(sealing) as CryptoKey,
          key,
        ),
      );
      const wrapped = new Uint8Array(iv.length + sealed.length);
      wrapped.set(iv);
      wrapped.set(sealed, iv.length);
      return { keyId: sealing, wrapped };
    },
    async unwrap(keyId, wrapped, context) {
      const key = keys.get(keyId);
      if (key === undefined)
        throw new Error("A data key was sealed by an unknown key");
      return new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: wrapped.slice(0, 12),
            additionalData: context,
          },
          key,
          wrapped.slice(12),
        ),
      );
    },
  };
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}
