import type {
  FailureRule,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";

/** A registry's domain lookup as `generate.ts` writes it. */
export interface Registry {
  readonly name: string;
  readonly origin: string;
  /** Where the lookup is, with `{name}` for the domain. */
  readonly path: string;
  /** The top-level domains it serves. */
  readonly tlds: readonly string[];
}

const label = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";

/** What an RDAP answer is, whatever it is about: the class of its object. */
export const rdapObject = {
  type: "object",
  properties: {
    objectClassName: { type: "string" },
    handle: { type: "string" },
  },
  required: ["objectClassName"],
} as const;

/** The registries that are not the one asked answer a lookup with a redirect to the right one. */
export const redirected: FailureRule = ({ response }) =>
  [301, 302, 303, 307, 308].includes(response.status)
    ? "provider_rejected"
    : undefined;

const description = (tlds: string) =>
  `Returns the registration of a domain under ${tlds}: \`ldhName\`, \`status\` (such as \`client transfer prohibited\`), \`events\` (\`registration\`, \`expiration\`, \`last changed\`, each with an \`eventDate\`), \`nameservers\`, \`entities\` (the registrar, with its name and IANA id; the registrant is redacted) and \`secureDNS\`. \`name\` is the registered domain, such as \`nic.club\`, in lower case, not a host under it. A domain that is not registered is not an error: the call ends with no result.`;

export function domainOperation(registry: Registry): OperationDefinition {
  const shown = registry.tlds
    .slice(0, 10)
    .map((tld) => `\`.${tld}\``)
    .join(", ");
  const tlds =
    registry.tlds.length === 1
      ? `\`.${registry.tlds[0]}\``
      : registry.tlds.length <= 10
        ? shown
        : `${registry.tlds.length} top-level domains, among them ${shown}`;
  // A registry of a few top-level domains takes only those; one of hundreds takes any.
  const tld =
    registry.tlds.length <= 60
      ? `(?:${registry.tlds.join("|")})`
      : "[a-z0-9-]{2,63}";
  const example = `nic.${registry.tlds[0]}`;
  return {
    name: registry.name,
    meta: {
      summary:
        `The registration of a domain under ${registry.tlds.length === 1 ? `.${registry.tlds[0]}` : `${registry.tlds.length} top-level domains of one registry`}: registrar, dates and status.`.slice(
          0,
          140,
        ),
      description: description(tlds),
      ...(registry.tlds.length > 10
        ? {
            notes: [
              `All its top-level domains: ${registry.tlds.join(", ")}.`.slice(
                0,
                300,
              ),
            ],
          }
        : {}),
    },
    examples: [{ input: { path: { name: example } } }],
    effect: "read",
    anonymous: true,
    input: parameters({
      path: {
        name: {
          type: "string",
          pattern: `^(?:${label}\\.)+${tld}$`,
        },
      },
    }),
    noResult: { when: ({ response }) => response.status === 404 },
    output: rdapObject,
    request: {
      baseUrl: registry.origin,
      method: "GET",
      path: registry.path,
    },
  };
}
