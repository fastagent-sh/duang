/**
 * The header that carries the client's address to Better Auth, which counts the limits on sign-in
 * by it. It is the server's own: what a client sends under this name is overwritten, never read.
 */
export const CLIENT_ADDRESS_HEADER = "x-duang-client-address";

/**
 * The request, answered with `address` in the header Better Auth reads and whatever a client wrote
 * there gone. The request is made again from its parts, because the request a platform's adapter
 * hands over cannot always be copied with other headers.
 */
export function withClientAddress(request: Request, address: string): Request {
  const headers = new Headers(request.headers);
  headers.set(CLIENT_ADDRESS_HEADER, address);
  const body =
    request.method === "GET" || request.method === "HEAD" ? null : request.body;
  return new Request(request.url, {
    method: request.method,
    headers,
    body,
    signal: request.signal,
    ...(body === null ? {} : { duplex: "half" }),
  } as RequestInit);
}
