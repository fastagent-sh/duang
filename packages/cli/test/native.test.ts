import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { nextPageCommand } from "../src/data-commands";
import { Machine } from "./support";

const ANSWER = {
  state: "succeeded",
  call_id: "call_1",
  request: { method: "GET", url: "https://api.example.test/v1/x" },
  served_by: {
    provider: "example",
    credential: "connection",
    connection: "conn_1",
  },
  http: { status: 404, headers: {} },
  data: { message: "not here" },
  cost: { charged_usd: "0" },
};

function signedIn(): Machine {
  const machine = new Machine();
  machine.env.DUANG_API_KEY = "duang_the-key";
  return machine;
}

test("a request is sent as the provider documents it, a GET by default", async () => {
  const machine = signedIn();
  machine.answers.push({ status: 200, body: ANSWER });
  const ran = await machine.command(
    "call",
    "https://api.example.test/v1/x?a=1",
    "-H",
    "Accept: text/csv",
    "--header",
    "X-Trace:t-1",
  );
  // The provider's 404 is its answer: the call succeeded.
  expect(ran.exit).toBe(0);
  expect(ran.json()).toMatchObject({
    state: "succeeded",
    http: { status: 404 },
  });
  expect(machine.seen[0]?.body).toEqual({
    request: {
      method: "GET",
      url: "https://api.example.test/v1/x?a=1",
      headers: { Accept: "text/csv", "X-Trace": "t-1" },
    },
    include: ["next_step"],
  });
});

test("a body makes it a POST unless -X says otherwise, and is JSON, from a file or standard input", async () => {
  const machine = signedIn();
  machine.files["q.json"] = '{"q":"from a file"}';
  machine.stdin = '"plain text"';
  for (let n = 0; n < 4; n++)
    machine.answers.push({ status: 200, body: ANSWER });
  await machine.command("call", "https://a.test/s", "-d", '{"q":1}');
  await machine.command("call", "https://a.test/s", "-d@q.json", "-Xput");
  await machine.command("call", "https://a.test/s", "--data", "-");
  await machine.command(
    "call",
    "https://a.test/s",
    "--idempotency-key",
    "k",
    "--account",
    "acc_1",
    "--metadata",
    '{"session":"s"}',
  );
  expect(
    machine.seen.map((seen) => {
      const { include: _, ...body } = seen.body as Record<string, unknown>;
      return body;
    }),
  ).toEqual([
    { request: { method: "POST", url: "https://a.test/s", body: { q: 1 } } },
    {
      request: {
        method: "PUT",
        url: "https://a.test/s",
        body: { q: "from a file" },
      },
    },
    {
      request: { method: "POST", url: "https://a.test/s", body: "plain text" },
    },
    {
      request: { method: "GET", url: "https://a.test/s" },
      account: "acc_1",
      idempotency_key: "k",
      metadata: { session: "s" },
    },
  ]);
});

// A result's next page is a request the provider wrote, cursors and all. Given whole, it is sent as
// it is, with nothing in it put through a shell; and the end of the pages is said, not sent.
test("a request given whole, such as a next page from standard input, is sent as it is", async () => {
  const machine = signedIn();
  const page = {
    method: "POST",
    url: "https://api.example.test/v1/x?cursor=a'b&c=1",
    headers: { "X-Page": "2" },
    body: { cursor: 'it\'s "quoted"' },
  };
  machine.stdin = JSON.stringify(page);
  machine.answers.push({ status: 200, body: ANSWER });
  const ran = await machine.command("call", "--request", "-");
  expect(ran.exit).toBe(0);
  expect(machine.seen[0]?.body).toEqual({
    request: page,
    include: ["next_step"],
  });
  machine.stdin = "null";
  const last = await machine.command("call", "--request", "-");
  expect(last.exit).toBe(2);
  expect(last.stderr).toContain("no next page");

  // --request preserves query and body_base64 and refuses conflicting body + body_base64.
  const withQueryAndBytes = {
    method: "POST",
    url: "https://api.example.test/v1/upload",
    query: { cursor: "p2", tags: ["a", "b"] },
    body_base64: "aGVsbG8=",
  };
  machine.stdin = JSON.stringify(withQueryAndBytes);
  machine.answers.push({ status: 200, body: ANSWER });
  const uploaded = await machine.command("call", "--request", "-");
  expect(uploaded.exit).toBe(0);
  expect(machine.seen[1]?.body).toEqual({
    request: withQueryAndBytes,
    include: ["next_step"],
  });

  machine.stdin = JSON.stringify({
    url: "https://api.example.test/v1/upload",
    body: { a: 1 },
    body_base64: "aGVsbG8=",
  });
  const conflict = await machine.command("call", "--request", "-");
  expect(conflict.exit).toBe(2);
  machine.stdin = JSON.stringify({ url: page.url, typo: true });
  expect((await machine.command("call", "--request", "-")).exit).toBe(2);
  expect(conflict.stderr).toContain("both `body` and `body_base64`");
  expect(machine.seen).toHaveLength(2);
});

test("a second request source cannot silently discard a partial refund amount", async () => {
  const machine = signedIn();
  const id = "api.stripe.com/v1/refunds";
  const url = `https://${id}`;
  const partial = JSON.stringify({
    url,
    body: { charge: "ch_Example", amount: 500 },
  });
  const full = JSON.stringify({ url, body: { charge: "ch_Example" } });
  const amount = '{"amount":500}';
  const charge = '{"charge":"ch_Example"}';
  for (const [flag, ...args] of [
    ["--data", id, "-X", "POST", "-d", amount, "--data", charge],
    ["--data", url, `--data=${amount}`, `-d${charge}`],
    ["--input", id, "-X", "POST", "--input", amount, `--input=${charge}`],
    ["--request", "--request", partial, "--request", full],
  ] as const) {
    const result = await machine.command(
      "call",
      ...args,
      "--idempotency-key",
      "example",
    );
    expect(result.exit, flag).toBe(2);
    expect(result.errorJson().error).toMatchObject({
      code: "usage",
      message: expect.stringContaining(flag),
    });
    expect(result.stderr).not.toMatch(/500|ch_Example/);
  }
  expect(machine.seen).toHaveLength(0);
});

test("what belongs to one kind of call is refused on the other, before anything is sent", async () => {
  const machine = signedIn();
  for (const argv of [
    ["call", "a/b"],
    ["call", "https://a.test/", "https://b.test/"],
    ["call", "https://a.test/", "--input", "{}"],
    ["call", "https://a.test/", "--provider", "x"],
    ["call", "https://a.test/", "--include", "data"],
    ["call", "a/b", "-X", "GET"],
    ["call", "a/b", "-H", "A: 1"],
    ["call", "a/b", "-d", "{}"],
    ["call", "https://a.test/", "-H", "no colon"],
    ["call", "https://a.test/", "-H", ": empty"],
    ["call", "https://a.test/", "-H", "A: 1", "-H", "a: 2"],
    ["call", "https://a.test/", "-d", "a=1&b=2"],
  ]) {
    const ran = await machine.command(...argv);
    expect(ran.exit, argv.join(" ")).toBe(2);
  }
  expect(machine.seen).toHaveLength(0);
});

test("the command for the next page keeps what the provider answered to one argument each, and its headers", () => {
  const cursor = "x'; echo pwned; '$(echo pwned)";
  const command = nextPageCommand({
    method: "POST",
    url: "https://api.example.test/v1/x?after=it's",
    headers: { "x-version": "2" },
    body: { after: cursor },
  });
  const printed = execFileSync(
    "sh",
    [
      "-c",
      `set -- ${command.replace(/^duang call /, "")}; printf '%s\\n' "$@"`,
    ],
    { encoding: "utf8" },
  );
  expect(printed.split("\n").slice(0, -1)).toEqual([
    "-X",
    "POST",
    "https://api.example.test/v1/x?after=it's",
    "-H",
    "x-version: 2",
    "-d",
    JSON.stringify({ after: cursor }),
  ]);

  const withQuery = nextPageCommand({
    method: "GET",
    url: "https://api.example.test/v1/items",
    query: { cursor: "next 2", tag: ["a", "b"] },
  });
  expect(withQuery).toBe(
    "duang call 'https://api.example.test/v1/items?cursor=next+2&tag=a&tag=b'",
  );
});
