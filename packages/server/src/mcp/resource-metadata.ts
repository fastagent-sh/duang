/** What RFC 9728 has a protected resource say about itself. */
export interface ResourceMetadata {
  /** The name a client asks for this server by, which a token it is given must be for. */
  readonly resource: string;
  /** Who issues the tokens: the issuer, whose own metadata says the rest. */
  readonly authorization_servers: readonly string[];
  readonly scopes_supported: readonly string[];
  readonly bearer_methods_supported: readonly ["header"];
  readonly resource_name: string;
}

export function resourceMetadata(options: {
  readonly resource: string;
  readonly issuer: string;
  readonly scopes: readonly string[];
}): ResourceMetadata {
  return {
    resource: options.resource,
    authorization_servers: [options.issuer],
    scopes_supported: options.scopes,
    // A token in a query string would end up in logs.
    bearer_methods_supported: ["header"],
    resource_name: "duang",
  };
}

/** Where the document is: the well-known prefix goes in front of the resource's own path. */
export function resourceMetadataPath(resource: string): string {
  return `/.well-known/oauth-protected-resource${new URL(resource).pathname}`;
}

/** The same, with the origin: what a challenge points a client to. */
export function resourceMetadataUrl(resource: string): string {
  return new URL(resourceMetadataPath(resource), resource).href;
}
