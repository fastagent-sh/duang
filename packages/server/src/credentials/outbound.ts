import type { PreparedBody, PreparedRequest } from "@duang-ai/engine/request";

/**
 * The request as it goes on the wire. Redirects are returned, not followed: a redirect would
 * carry the credential to an address nobody checked, and a provider's 3xx is part of its answer.
 */
export function outbound(
  request: PreparedRequest,
  signal: AbortSignal,
): Request {
  const headers = new Headers(request.headers);
  // The runtime decodes a compressed body but leaves `content-encoding` on the response, and
  // `safeResponse` refuses a response that names one. Asking for no compression keeps the two
  // in agreement; a caller that asks for a coding itself is left with the refusal.
  if (!headers.has("accept-encoding"))
    headers.set("accept-encoding", "identity");
  const sent = serialized(request.body);
  if (sent !== undefined && !headers.has("content-type"))
    headers.set("content-type", sent.type);
  return new Request(request.url, {
    method: request.method,
    headers,
    redirect: "manual",
    signal,
    ...(sent === undefined ? {} : { body: sent.payload }),
  });
}

/**
 * A body as it goes on the wire, and the type it is sent as. A signature of a request is made over
 * these bytes, so what is signed and what is sent come from here and cannot differ.
 */
export function serialized(
  body: PreparedBody | undefined,
): { payload: string | Uint8Array<ArrayBuffer>; type: string } | undefined {
  switch (body?.kind) {
    case undefined:
      return undefined;
    case "json":
      return { payload: JSON.stringify(body.value), type: "application/json" };
    case "form": {
      const form = new URLSearchParams();
      for (const [name, value] of Object.entries(body.fields))
        for (const item of typeof value === "string" ? [value] : value)
          form.append(name, item);
      return {
        payload: form.toString(),
        type: "application/x-www-form-urlencoded",
      };
    }
    case "text":
      return { payload: body.value, type: "text/plain;charset=UTF-8" };
    case "bytes":
      return {
        payload: new Uint8Array(body.value),
        type: "application/octet-stream",
      };
  }
}
