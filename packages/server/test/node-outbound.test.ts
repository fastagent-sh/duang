import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PUBLIC_DESTINATIONS } from "../src/index";
import {
  isPrivateAddress,
  PrivateDestinationError,
  publicFetch,
} from "../src/node/outbound";

let server: Server;
let port: number;
beforeAll(async () => {
  server = createServer((_, response) => response.end("reached"));
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.close();
});

async function refusal(run: Promise<Response>): Promise<unknown> {
  const error = await run.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(TypeError);
  return (error as TypeError).cause;
}

test("a name that resolves to this machine is not connected to", async () => {
  const fetch = publicFetch(PUBLIC_DESTINATIONS);
  expect(
    await refusal(fetch(new Request(`http://localhost:${port}/`))),
  ).toBeInstanceOf(PrivateDestinationError);
});

test("an address written as one is checked too", async () => {
  const fetch = publicFetch(PUBLIC_DESTINATIONS);
  for (const host of ["127.0.0.1", "[::1]"])
    expect(
      await refusal(fetch(new Request(`http://${host}:${port}/`))),
      host,
    ).toBeInstanceOf(PrivateDestinationError);
});

test("private, shared, link-local and reserved addresses are private in either family", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "fd00::1",
    "fe80::1",
    "not an address",
  ])
    expect(isPrivateAddress(address), address).toBe(true);
  for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])
    expect(isPrivateAddress(address), address).toBe(false);
});
