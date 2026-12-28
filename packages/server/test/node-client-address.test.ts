import { BlockList } from "node:net";
import { expect, test } from "vitest";
import { clientAddress } from "../src/node/client-address";

const proxies = new BlockList();
proxies.addSubnet("10.0.0.0", 8, "ipv4");
const none = new BlockList();

test("without a trusted proxy the connection is the client, whatever it writes", () => {
  expect(clientAddress("203.0.113.9", "198.51.100.1", none)).toBe(
    "203.0.113.9",
  );
  expect(clientAddress("203.0.113.9", "198.51.100.1", proxies)).toBe(
    "203.0.113.9",
  );
});

test("behind trusted proxies the client is the first address from the right that is not one", () => {
  expect(clientAddress("10.0.0.2", "198.51.100.1", proxies)).toBe(
    "198.51.100.1",
  );
  // A client that writes its own header before the proxy appends to it gains nothing.
  expect(
    clientAddress("10.0.0.2", "1.2.3.4, 198.51.100.1, 10.0.0.3", proxies),
  ).toBe("198.51.100.1");
});
