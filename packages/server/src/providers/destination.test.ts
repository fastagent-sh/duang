import { describe, expect, test } from "vitest";
import {
  checkDestination,
  type Destination,
  type DestinationPolicy,
  PUBLIC_DESTINATIONS,
  type RefusalReason,
} from "./destination";

const check = (
  address: string,
  policy: DestinationPolicy = PUBLIC_DESTINATIONS,
) => checkDestination(address, policy);
const refused = (reason: RefusalReason): Destination => ({
  kind: "refused",
  reason,
});

describe("destinations", () => {
  test("a public name on the default port is allowed, written however it is cased or encoded", () => {
    for (const [address, host] of [
      ["https://api.acme.example/v2", "api.acme.example"],
      ["https://API.Acme.Example:443/x?q=1", "api.acme.example"],
      ["https://api.acme.example./", "api.acme.example"],
      ["https://bücher.example/", "xn--bcher-kva.example"],
      ["https://a.b.c.d.co.uk", "a.b.c.d.co.uk"],
      ["https://internal.example.com", "internal.example.com"],
      ["https://localhost.example.com", "localhost.example.com"],
      ["https://local-api.example.com", "local-api.example.com"],
    ] as const)
      expect(check(address)).toEqual({ kind: "allowed", host, port: 443 });
  });

  test("an address, in any notation, is refused, public or not", () => {
    for (const address of [
      "https://127.0.0.1",
      "https://10.0.0.5/",
      "https://192.168.1.1",
      "https://169.254.169.254/latest/meta-data",
      "https://8.8.8.8",
      "https://2130706433",
      "https://0x7f.0.0.1",
      "https://017700000001",
      "https://127.1",
      "https://0",
      "https://[::1]/",
      "https://[fd00::1]/",
      "https://[::ffff:127.0.0.1]/",
      "https://[2001:db8::1]:443/",
    ])
      expect(check(address)).toEqual(refused("ip_address"));
  });

  test("a name that is not public is refused, whatever it is dressed in", () => {
    for (const address of [
      "https://localhost",
      "https://LOCALHOST",
      "https://localhost.",
      "https://localhost%2e",
      "https://ｌｏｃａｌｈｏｓｔ",
      "https://api.localhost",
      "https://db",
      "https://intranet",
      "https://printer.local",
      "https://api.acme.internal",
      "https://x.y.lan",
      "https://router.home.arpa",
      "https://home.arpa",
      "https://in-addr.arpa",
      "https://1.0.0.127.in-addr.arpa",
      "https://x.ip6.arpa",
      "https://jenkins.corp",
      "https://api.private",
    ])
      expect(check(address)).toEqual(refused("internal_name"));
  });

  test("anything that is not a plain https address is refused", () => {
    expect(check("http://api.acme.example")).toEqual(refused("not_https"));
    expect(check("ftp://api.acme.example")).toEqual(refused("not_https"));
    expect(check("javascript:alert(1)")).toEqual(refused("not_https"));
    expect(check("https://user:pw@api.acme.example")).toEqual(
      refused("credentials_in_url"),
    );
    expect(check("https://user@api.acme.example")).toEqual(
      refused("credentials_in_url"),
    );
    for (const address of [
      "",
      "not a url",
      "api.acme.example",
      "//api.acme.example",
      "https://",
      "https://.",
      "https://a..b",
      "https://exa\tmple.com",
      "https://exa\nmple.com",
      "https://api.acme.example\\@evil.example",
      "https://api.acme.example/#fragment",
      "https://a b.example",
      "https://1.2.3.4.5",
      `https://${"a".repeat(64)}.example`,
      `https://${`${"a".repeat(60)}.`.repeat(5)}example`,
      "https://api.acme.example:65536",
      "https://\ud800.example",
    ])
      expect(check(address)).toEqual(refused("invalid_url"));
  });

  test("only the ports the policy names are allowed", () => {
    for (const address of [
      "https://api.acme.example:80",
      "https://api.acme.example:8443",
      "https://api.acme.example:0",
      "https://api.acme.example:65535",
    ])
      expect(check(address)).toEqual(refused("port_not_allowed"));
    const wider = { ports: [443, 8443] };
    expect(check("https://api.acme.example:8443", wider)).toEqual({
      kind: "allowed",
      host: "api.acme.example",
      port: 8443,
    });
    expect(check("https://api.acme.example:9443", wider)).toEqual(
      refused("port_not_allowed"),
    );
  });

  test("an administrator can allow internal hosts, by name, address or suffix, and nothing else changes", () => {
    const policy: DestinationPolicy = {
      ports: [443],
      allowedHosts: [
        "API.Acme.Internal",
        ".corp.internal",
        "10.0.0.5",
        "10.1",
        "[fd00::1]",
        "db",
      ],
    };
    for (const address of [
      "https://api.acme.internal",
      "https://api.acme.internal./",
      "https://x.corp.internal",
      "https://a.b.corp.internal",
      "https://10.0.0.5",
      "https://10.0.0.1",
      "https://[fd00::1]",
      "https://db",
    ])
      expect(check(address, policy).kind).toBe("allowed");
    for (const [address, reason] of [
      ["https://corp.internal", "internal_name"],
      ["https://evilcorp.internal", "internal_name"],
      ["https://corp.internal.evil.example", undefined],
      ["https://other.internal", "internal_name"],
      ["https://10.0.0.6", "ip_address"],
      ["https://[fd00::2]", "ip_address"],
      ["https://cache", "internal_name"],
      ["https://api.acme.internal:8443", "port_not_allowed"],
      ["http://api.acme.internal", "not_https"],
      ["https://u:p@api.acme.example", "credentials_in_url"],
    ] as const) {
      const result = check(address, policy);
      if (reason === undefined)
        // A public name needs no allowance.
        expect(result.kind).toBe("allowed");
      else expect(result).toEqual(refused(reason));
    }
  });
});
