import { type BlockList, isIP } from "node:net";

/**
 * The address a request comes from. A client can write any `X-Forwarded-For` it likes, so it is
 * read only when the connection comes from a trusted proxy, and then from the right: each trusted
 * proxy appends the address it was connected from, and the first address that is not a trusted
 * proxy is the client. The limits on sign-in are counted by this address.
 */
export function clientAddress(
  connectedFrom: string,
  forwardedFor: string | null,
  trusted: BlockList,
): string {
  let address = plain(connectedFrom);
  if (forwardedFor === null) return address;
  const hops = forwardedFor.split(",").map((hop) => plain(hop.trim()));
  while (isTrusted(address, trusted)) {
    const next = hops.pop();
    // What a trusted proxy reports as no address at all leaves the proxy as the client.
    if (next === undefined || isIP(next) === 0) break;
    address = next;
  }
  return address;
}

function isTrusted(address: string, trusted: BlockList): boolean {
  const family = isIP(address);
  return family !== 0 && trusted.check(address, family === 4 ? "ipv4" : "ipv6");
}

/** An IPv4 address the socket reports in its IPv6 form is the IPv4 address. */
function plain(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  return mapped?.[1] ?? address;
}
