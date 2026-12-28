// Without the characters that are easily taken for another, since a person reads it out or types
// it from a screen.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export const GENERATED_LENGTH = 20;

/** A password nobody has chosen, drawn evenly from the characters of the alphabet. */
export function generatePassword(): string {
  // Bytes past the last whole multiple of the alphabet would favour its first characters.
  const usable = 256 - (256 % ALPHABET.length);
  let password = "";
  while (password.length < GENERATED_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte >= usable || password.length === GENERATED_LENGTH) continue;
      password += ALPHABET[byte % ALPHABET.length];
    }
  }
  return password;
}
