import { mkdtemp, readdir, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CallIdSchema } from "@duang-ai/engine/ids";
import { Schema } from "effect";
import { expect, test } from "vitest";
import { RETENTION_MS, type ResultStore } from "../src/index";
import { directoryResults } from "../src/node/results";

const callId = Schema.decodeSync(CallIdSchema);
type Content = Parameters<ResultStore["put"]>[2];
const content = { data: { answer: 42 } } as unknown as Content;

function dataDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "duang-results-"));
}

test("content is read back by its team, and is none to another team", async () => {
  const results = directoryResults(await dataDirectory());
  await results.put("team-a", callId("call_1"), content);
  expect(await results.get("team-a", callId("call_1"))).toEqual(content);
  expect(await results.get("team-b", callId("call_1"))).toBeUndefined();
  expect(await results.get("team-a", callId("call_2"))).toBeUndefined();
});

test("no id names a path outside the directory", async () => {
  const directory = await dataDirectory();
  const results = directoryResults(join(directory, "results"));
  for (const [team, call] of [
    ["..", "call_1"],
    ["../..", "call_x"],
    ["team", "call_/../../escape"],
    ["a/b", "call_."],
  ] as const) {
    const id = callId(call);
    await results.put(team, id, content);
    expect(await results.get(team, id)).toEqual(content);
  }
  expect(await readdir(directory)).toEqual(["results"]);
});

test("content is let go once the retention has passed, and not before", async () => {
  const directory = await dataDirectory();
  const results = directoryResults(directory);
  await results.put("team", callId("call_old"), content);
  await results.put("team", callId("call_new"), content);
  const [team] = await readdir(directory);
  const files = await readdir(join(directory, String(team)));
  const old = files.find((name) =>
    name.startsWith(Buffer.from("call_old").toString("base64url")),
  );
  const past = new Date(Date.now() - RETENTION_MS - 1000);
  await utimes(join(directory, String(team), String(old)), past, past);
  await results.sweep();
  expect(await results.get("team", callId("call_old"))).toBeUndefined();
  expect(await results.get("team", callId("call_new"))).toEqual(content);
});
