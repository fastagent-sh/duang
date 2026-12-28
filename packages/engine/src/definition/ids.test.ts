import { describe, expect, it, test } from "@effect/vitest";
import { Result } from "effect";
import {
  CallIdSchema,
  CapabilityIdSchema,
  ConnectionIdSchema,
  CredentialIdSchema,
  decodeCallId,
  decodeCapabilityId,
  decodeConnectionId,
  decodeCredentialId,
  decodeProviderId,
  decodeTeamId,
  encodeTypeIdSuffix,
  isCallId,
  isCapabilityId,
  isConnectionId,
  isCredentialId,
  isProviderId,
  isTeamId,
  newCallId,
  newConnectionId,
  newTypeId,
  ProviderIdSchema,
  TeamIdSchema,
} from "./ids";

describe("nominal domain IDs", () => {
  it.prop(
    "all schema-derived branded IDs satisfy their guards and round-trip cleanly",
    {
      teamId: TeamIdSchema,
      callId: CallIdSchema,
      connectionId: ConnectionIdSchema,
      credentialId: CredentialIdSchema,
      providerId: ProviderIdSchema,
      capabilityId: CapabilityIdSchema,
    },
    ({
      teamId,
      callId,
      connectionId,
      credentialId,
      providerId,
      capabilityId,
    }) => {
      expect(isTeamId(teamId)).toBe(true);
      expect(Result.isSuccess(decodeTeamId(teamId))).toBe(true);

      expect(isCallId(callId)).toBe(true);
      expect(callId.startsWith("call_")).toBe(true);
      expect(Result.isSuccess(decodeCallId(callId))).toBe(true);

      expect(isConnectionId(connectionId)).toBe(true);
      expect(Result.isSuccess(decodeConnectionId(connectionId))).toBe(true);

      expect(isCredentialId(credentialId)).toBe(true);
      expect(Result.isSuccess(decodeCredentialId(credentialId))).toBe(true);

      expect(isProviderId(providerId)).toBe(true);
      expect(Result.isSuccess(decodeProviderId(providerId))).toBe(true);

      expect(isCapabilityId(capabilityId)).toBe(true);
      expect(Result.isSuccess(decodeCapabilityId(capabilityId))).toBe(true);
    },
  );

  test("rejects malformed or cross-format IDs", () => {
    for (const bad of ["", " ", " team", "team "]) {
      expect(Result.isFailure(decodeTeamId(bad))).toBe(true);
      expect(Result.isFailure(decodeConnectionId(bad))).toBe(true);
      expect(Result.isFailure(decodeCredentialId(bad))).toBe(true);
    }
    for (const bad of [
      "",
      "call_",
      "call_\n",
      "call_a\nb",
      "not_a_call",
      "CALL_123",
    ])
      expect(Result.isFailure(decodeCallId(bad))).toBe(true);
    for (const bad of ["", "1abc", "Bad-Name", "a--b", "a_b", "a.b"])
      expect(Result.isFailure(decodeProviderId(bad))).toBe(true);
    for (const bad of ["", "single", "Upper.case", "a..b", "a.b-c"])
      expect(Result.isFailure(decodeCapabilityId(bad))).toBe(true);
  });

  test("newTypeId / newCallId / newConnectionId conform to TypeID spec and sort by time", () => {
    // Official TypeID spec test vector: UUID 01890a5d-ac96-774b-bcce-b302099a8057
    const vector = Uint8Array.from([
      0x01, 0x89, 0x0a, 0x5d, 0xac, 0x96, 0x77, 0x4b, 0xbc, 0xce, 0xb3, 0x02,
      0x09, 0x9a, 0x80, 0x57,
    ]);
    expect(encodeTypeIdSuffix(vector)).toBe("01h455vb4pex5vsknk084sn02q");

    const earlier = newCallId(1_700_000_000_000);
    const later = newCallId(1_700_000_001_000);
    expect(earlier).toMatch(/^call_[0-7][0-9a-hjkmnp-tv-z]{25}$/);
    expect(later).toMatch(/^call_[0-7][0-9a-hjkmnp-tv-z]{25}$/);
    expect(earlier.length).toBe(31);
    expect(earlier < later).toBe(true);
    expect(isCallId(earlier)).toBe(true);

    const connId = newConnectionId(1_700_000_000_000);
    expect(connId).toMatch(/^conn_[0-7][0-9a-hjkmnp-tv-z]{25}$/);
    expect(isConnectionId(connId)).toBe(true);

    expect(() => newTypeId("BAD")).toThrow("Invalid TypeID prefix");
    expect(() => newTypeId("call", Number.NaN)).toThrow(
      "Invalid TypeID timestamp",
    );
    expect(() => newTypeId("call", -1)).toThrow("Invalid TypeID timestamp");
    expect(() => newTypeId("call", 0x1_0000_0000_0000)).toThrow(
      "Invalid TypeID timestamp",
    );
    expect(() => encodeTypeIdSuffix(new Uint8Array(8))).toThrow(
      "exactly 16 bytes",
    );
  });
});
