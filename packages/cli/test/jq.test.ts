import { expect, test } from "vitest";
import { UsageError } from "../src/errors";
import { compileSelector } from "../src/jq";

const result = {
  state: "succeeded",
  output: { email: "a@b.test", verified: true, tags: ["x", "y"] },
  items: [{ id: 1 }, { id: 2 }],
  none: null,
  "odd key": 7,
};

const select = (expression: string) => compileSelector(expression)(result);

test("a field, a path, an index and every item are selected as jq selects them", () => {
  expect(select(".")).toEqual([result]);
  expect(select(".state")).toEqual(["succeeded"]);
  expect(select(".output.email")).toEqual(["a@b.test"]);
  expect(select(".output.tags[1]")).toEqual(["y"]);
  expect(select(".output.tags[-1]")).toEqual(["y"]);
  expect(select(".items[].id")).toEqual([1, 2]);
  expect(select('.["odd key"]')).toEqual([7]);
  expect(select(".missing")).toEqual([null]);
  expect(select(".none.deeper")).toEqual([null]);
  expect(select(".items[5]")).toEqual([null]);
});

test("what is not a selection is refused before anything runs", () => {
  for (const expression of [
    "$ENV",
    "env",
    ".a + 1",
    ".a | map(.b)",
    "..",
    ".[",
    ".a b",
    "input",
    ".[1:2]",
    "import",
  ])
    expect(() => compileSelector(expression), expression).toThrow(UsageError);
  // What it does not take is said with where it can be done: by jq, given the answer as JSON.
  expect(() => compileSelector(".a | map(.b)")).toThrow(
    "--json | jq '.a | map(.b)'",
  );
});

test("a name that looks like a path does not escape the object it is in", () => {
  expect(compileSelector(".__proto__")({})).toEqual([null]);
  expect(compileSelector(".constructor")({})).toEqual([null]);
});
