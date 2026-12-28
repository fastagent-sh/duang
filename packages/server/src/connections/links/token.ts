/**
 * The characters of a link's token: lower-case letters and digits, without `i`, `l`, `o`, `0` and
 * `1`, which a person or a model reads for one another when it copies the address.
 */
export const TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
/** 12 of 31 characters are 59 bits. Nobody guesses one within ten minutes, and a link opens nothing for anyone who is not a signed-in member of its team. */
export const TOKEN_LENGTH = 12;

export function newToken(): string {
  // A byte that would favour the first characters of the alphabet is not used.
  const usable = 256 - (256 % TOKEN_ALPHABET.length);
  let token = "";
  while (token.length < TOKEN_LENGTH) {
    const bytes = new Uint8Array(TOKEN_LENGTH);
    crypto.getRandomValues(bytes);
    for (const byte of bytes)
      if (byte < usable && token.length < TOKEN_LENGTH)
        token += TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length];
  }
  return token;
}
