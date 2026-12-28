import { expect, test } from "vitest";
import { isTeamKey } from "./format";

// Checksums computed outside this code, with zlib's CRC-32 and a separate base 62 encoder, so
// that a mistake in the implementation cannot also be in the expectation. The last one has a
// checksum that needs a leading zero.
const KNOWN: readonly (readonly [random: string, checksum: string])[] = [
  ["0123456789ABCDEFGHIJKLMNOPQRSTUV", "1ggZdL"],
  ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "3i8aJj"],
  ["Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz", "0kx2ot"],
];

for (const [random, checksum] of KNOWN) {
  test(`${random} is followed by the checksum ${checksum}`, () => {
    expect(isTeamKey(`duang_${random}${checksum}`)).toBe(true);
  });
}

test("a key whose random part or checksum was changed by one character is refused", () => {
  const [random, checksum] = KNOWN[0] as (typeof KNOWN)[number];
  const key = `duang_${random}${checksum}`;
  for (let index = "duang_".length; index < key.length; index++) {
    const changed = key[index] === "a" ? "b" : "a";
    expect(
      isTeamKey(key.slice(0, index) + changed + key.slice(index + 1)),
    ).toBe(false);
  }
});
