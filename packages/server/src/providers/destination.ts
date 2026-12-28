/**
 * Where a request may go. By default, a public DNS name on port 443; whoever runs a deployment may
 * allow more, and a member never can.
 */
export interface DestinationPolicy {
  readonly ports: readonly number[];
  /**
   * Hosts that are allowed although they look internal: an exact name or address, or a suffix that
   * starts with a dot, which matches subdomains but not the name itself. Ports still apply.
   */
  readonly allowedHosts?: readonly string[];
}

export const PUBLIC_DESTINATIONS: DestinationPolicy = { ports: [443] };

export type RefusalReason =
  | "invalid_url"
  | "not_https"
  | "credentials_in_url"
  | "ip_address"
  | "internal_name"
  | "port_not_allowed";

export type Destination =
  | {
      readonly kind: "allowed";
      /** The host as it will be connected to: lower case, punycode, no trailing dot. */
      readonly host: string;
      readonly port: number;
    }
  | { readonly kind: "refused"; readonly reason: RefusalReason };

// Names that are never public. A single label, such as `db`, is also internal: it only resolves
// through a search domain.
const INTERNAL_SUFFIXES = [
  "localhost",
  "local",
  "localdomain",
  "internal",
  "intranet",
  "lan",
  "home",
  "corp",
  "private",
  "home.arpa",
  "in-addr.arpa",
  "ip6.arpa",
];

/**
 * A check of the address alone, before anything is sent. It cannot see what a public name
 * resolves to, so a name that points at a private address is for the connection to refuse; this
 * only keeps out what can be told from the text. Redirects are not followed, so it need not be
 * repeated for them.
 */
export function checkDestination(
  address: string,
  policy: DestinationPolicy,
): Destination {
  const refuse = (reason: RefusalReason): Destination => ({
    kind: "refused",
    reason,
  });
  // The URL parser silently drops tabs and newlines and reads a backslash as a slash, so what it
  // would make of such an address differs from what the person wrote.
  if (
    typeof address !== "string" ||
    !address.isWellFormed() ||
    /[\s\\\p{Cc}#]/u.test(address)
  )
    return refuse("invalid_url");
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return refuse("invalid_url");
  }
  if (url.protocol !== "https:") return refuse("not_https");
  if (url.username !== "" || url.password !== "")
    return refuse("credentials_in_url");
  // The parser has turned 2130706433, 0x7f.1 and 017700000001 into 127.0.0.1, and IPv6 into brackets.
  const host = url.hostname.endsWith(".")
    ? url.hostname.slice(0, -1)
    : url.hostname;
  const allowed = isAllowedHost(host, policy);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) {
    if (!allowed) return refuse("ip_address");
  } else {
    const labels = host.split(".");
    if (
      host.length > 253 ||
      labels.some((label) => label === "" || label.length > 63)
    )
      return refuse("invalid_url");
    if (
      !allowed &&
      (labels.length === 1 ||
        INTERNAL_SUFFIXES.some(
          (suffix) => host === suffix || host.endsWith(`.${suffix}`),
        ))
    )
      return refuse("internal_name");
  }
  const port = url.port === "" ? 443 : Number(url.port);
  if (!policy.ports.includes(port)) return refuse("port_not_allowed");
  return { kind: "allowed", host, port };
}

/**
 * Whether the policy allows this host by name although it looks internal. The connection the
 * host makes must let such a host reach whatever address it resolves to.
 */
export function isAllowedHost(
  host: string,
  policy: DestinationPolicy,
): boolean {
  return (policy.allowedHosts ?? []).some((entry) => {
    // An entry is a host and nothing else; one with a path, port or credentials allows nothing.
    if (
      /[\s/\\?#@]/.test(entry) ||
      (!entry.startsWith("[") && entry.includes(":"))
    )
      return false;
    const suffix = entry.startsWith(".");
    try {
      // Normalized the way the address is, so 10.1 and a mixed-case name compare equal.
      const name = new URL(
        `https://${suffix ? "x" : ""}${entry}`,
      ).hostname.replace(/\.$/, "");
      // A bare "." would otherwise be an empty suffix that every host ends with.
      return suffix
        ? name.length > 1 && host.endsWith(name.slice(1))
        : host === name;
    } catch {
      // A mistyped entry allows nothing.
      return false;
    }
  });
}
