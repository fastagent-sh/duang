import { Schema } from "effect";

export const CALL_ID_PATTERN = /^call_.+$/;
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const CAPABILITY_ID_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9]+)+$/;
const TYPEID_PREFIX_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;
const TYPEID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/** Encodes a 16-byte UUID into the 26-character lowercase Crockford Base32 TypeID suffix. */
export function encodeTypeIdSuffix(bytes: Uint8Array): string {
  if (bytes.length !== 16)
    throw new Error("TypeID encoding requires exactly 16 bytes");
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  const chars = new Array<string>(26);
  for (let i = 25; i >= 0; i -= 1) {
    chars[i] = TYPEID_ALPHABET[Number(value & 31n)] as string;
    value >>= 5n;
  }
  return chars.join("");
}

/**
 * Generates a time-ordered TypeID (`<prefix>_<26-char base32 UUIDv7>`): 128-bit uniqueness,
 * millisecond sortable for B-tree indexes, hyphen-free for terminal double-click copy, and
 * compact for agent token budgets.
 */
export function newTypeId<P extends string>(
  prefix: P,
  now: number = Date.now(),
): `${P}_${string}` {
  if (!TYPEID_PREFIX_PATTERN.test(prefix))
    throw new Error(`Invalid TypeID prefix: ${prefix}`);
  if (!Number.isFinite(now) || now < 0 || now > 0xffff_ffff_ffff)
    throw new Error(`Invalid TypeID timestamp: ${String(now)}`);
  const ts = Math.floor(now);
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes.subarray(6));
  bytes[0] = Math.floor(ts / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ts / 2 ** 32) & 0xff;
  bytes[2] = (ts >>> 24) & 0xff;
  bytes[3] = (ts >>> 16) & 0xff;
  bytes[4] = (ts >>> 8) & 0xff;
  bytes[5] = ts & 0xff;
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return `${prefix}_${encodeTypeIdSuffix(bytes)}`;
}

export function newCallId(now?: number): CallId {
  return Schema.decodeSync(CallIdSchema)(newTypeId("call", now));
}

export function newConnectionId(now?: number): ConnectionId {
  return Schema.decodeSync(ConnectionIdSchema)(newTypeId("conn", now));
}

export const TeamIdSchema = Schema.NonEmptyString.check(
  Schema.isTrimmed(),
).pipe(Schema.brand("TeamId"));
export type TeamId = typeof TeamIdSchema.Type;
export const isTeamId: (value: unknown) => value is TeamId =
  Schema.is(TeamIdSchema);
export const decodeTeamId = Schema.decodeUnknownResult(TeamIdSchema);

export const CallIdSchema = Schema.TemplateLiteral([
  Schema.Literal("call_"),
  Schema.NonEmptyString,
])
  .check(Schema.isPattern(CALL_ID_PATTERN))
  .pipe(Schema.brand("CallId"));
export type CallId = typeof CallIdSchema.Type;
export const isCallId: (value: unknown) => value is CallId =
  Schema.is(CallIdSchema);
export const decodeCallId = Schema.decodeUnknownResult(CallIdSchema);

export const ConnectionIdSchema = Schema.NonEmptyString.check(
  Schema.isTrimmed(),
).pipe(Schema.brand("ConnectionId"));
export type ConnectionId = typeof ConnectionIdSchema.Type;
export const isConnectionId: (value: unknown) => value is ConnectionId =
  Schema.is(ConnectionIdSchema);
export const decodeConnectionId =
  Schema.decodeUnknownResult(ConnectionIdSchema);

export const CredentialIdSchema = Schema.NonEmptyString.check(
  Schema.isTrimmed(),
).pipe(Schema.brand("CredentialId"));
export type CredentialId = typeof CredentialIdSchema.Type;
export const isCredentialId: (value: unknown) => value is CredentialId =
  Schema.is(CredentialIdSchema);
export const decodeCredentialId =
  Schema.decodeUnknownResult(CredentialIdSchema);

export const ProviderIdSchema = Schema.String.check(
  Schema.isPattern(PROVIDER_ID_PATTERN),
).pipe(Schema.brand("ProviderId"));
export type ProviderId = typeof ProviderIdSchema.Type;
export const isProviderId: (value: unknown) => value is ProviderId =
  Schema.is(ProviderIdSchema);
export const decodeProviderId = Schema.decodeUnknownResult(ProviderIdSchema);

export const CapabilityIdSchema = Schema.String.check(
  Schema.isPattern(CAPABILITY_ID_PATTERN),
).pipe(Schema.brand("CapabilityId"));
export type CapabilityId = typeof CapabilityIdSchema.Type;
export const isCapabilityId: (value: unknown) => value is CapabilityId =
  Schema.is(CapabilityIdSchema);
export const decodeCapabilityId =
  Schema.decodeUnknownResult(CapabilityIdSchema);
