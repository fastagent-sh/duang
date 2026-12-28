const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const PREFIX = "duang_";
const RANDOM_LENGTH = 32;
const CHECKSUM_LENGTH = 6;

/** Total length of a team key: the prefix, the random part and its checksum. */
export const TEAM_KEY_LENGTH = PREFIX.length + RANDOM_LENGTH + CHECKSUM_LENGTH;

export function createTeamKey(): string {
  let random = "";
  while (random.length < RANDOM_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(48))) {
      // 248 is the largest multiple of 62 below 256; taking the rest would make the first
      // characters of the alphabet likelier.
      if (byte < 248 && random.length < RANDOM_LENGTH)
        random += ALPHABET.charAt(byte % 62);
    }
  }
  return PREFIX + random + checksum(random);
}

/**
 * Whether a string is shaped like a key duang issued, so a typo or a truncated copy is refused
 * without a database lookup. It says nothing about whether the key exists.
 */
export function isTeamKey(key: string): boolean {
  if (key.length !== TEAM_KEY_LENGTH || !key.startsWith(PREFIX)) return false;
  const body = key.slice(PREFIX.length);
  return (
    /^[0-9A-Za-z]+$/.test(body) &&
    body.slice(RANDOM_LENGTH) === checksum(body.slice(0, RANDOM_LENGTH))
  );
}

/** CRC-32 of the random part, written in base 62 and padded to a fixed width. */
function checksum(random: string): string {
  let crc = 0xffffffff;
  for (let index = 0; index < random.length; index++) {
    crc ^= random.charCodeAt(index);
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  let rest = (crc ^ 0xffffffff) >>> 0;
  let encoded = "";
  do {
    encoded = ALPHABET.charAt(rest % 62) + encoded;
    rest = Math.floor(rest / 62);
  } while (rest > 0);
  return encoded.padStart(CHECKSUM_LENGTH, "0");
}
