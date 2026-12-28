import { lookup as resolve } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Schema } from "effect";
import { Agent, buildConnector } from "undici";
import {
  type DestinationPolicy,
  isAllowedHost,
} from "../providers/destination";

/**
 * Where a request to a provider must never go: this machine, private and shared networks, link
 * local addresses (where cloud metadata answers) and what is reserved, in either family. IPv6
 * forms that carry an IPv4 address (mapped, NAT64, 6to4, Teredo) are refused whole.
 */
const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  PRIVATE.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const)
  PRIVATE.addSubnet(network, prefix, "ipv6");

export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  if (family === 4) return PRIVATE.check(address, "ipv4");
  // The block list checks an IPv4 address against IPv6 rules in its mapped form, so the mapped
  // range cannot be a rule there without blocking every IPv4 address.
  if (new URL(`http://[${address}]`).hostname.startsWith("[::ffff:"))
    return true;
  return PRIVATE.check(address, "ipv6");
}

export class PrivateDestinationError extends Schema.TaggedError<
  PrivateDestinationError,
  { readonly brand: unique symbol }
>()("PrivateDestinationError", {
  host: Schema.String,
}) {
  override get message(): string {
    return `${this.host} is not a public address`;
  }
}

/**
 * `fetch` that refuses to connect to a private address. The check is made on the address the
 * connection is about to use, after the name is resolved, so a name that resolves to a public
 * address when it is checked and a private one when it is used cannot get through. A host the
 * policy allows by name is connected to wherever it resolves.
 */
export function publicFetch(
  policy: DestinationPolicy,
): (request: Request) => Promise<Response> {
  const lookup: LookupFunction = (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const allowed = isAllowedHost(hostname, policy);
      if (
        !allowed &&
        addresses.some(({ address }) => isPrivateAddress(address))
      )
        return callback(new PrivateDestinationError({ host: hostname }), "", 0);
      if (options.all) return callback(null, addresses as never);
      const [first] = addresses;
      if (first === undefined)
        return callback(new PrivateDestinationError({ host: hostname }), "", 0);
      callback(null, first.address, first.family);
    });
  };
  const connect = buildConnector({ lookup });
  const dispatcher = new Agent({
    // A host written as an address is never resolved, so it is checked here.
    connect(options, callback) {
      const host = options.hostname.replace(/^\[|\]$/g, "");
      if (
        isIP(host) !== 0 &&
        isPrivateAddress(host) &&
        !isAllowedHost(host, policy)
      )
        return callback(new PrivateDestinationError({ host }), null);
      return connect(options, callback);
    },
  });
  return (request) => fetch(request, { dispatcher } as RequestInit);
}
