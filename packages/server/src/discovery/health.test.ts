import { expect, test } from "vitest";
import { healthReader, type Observation, providerHealthOf } from "./health";

const answered: Observation = { operation: "search", observed: "answered" };
const failed: Observation = { operation: "search", observed: "failed" };
const state = (observations: readonly Observation[]) =>
  providerHealthOf(observations).operation("search").state;

// Little or no traffic is no evidence against a provider, and an agent would avoid one it is told
// nothing of; one failure among a few attempts is not either.
test("a provider is healthy until it is seen to fail", () => {
  expect(state([])).toBe("healthy");
  expect(state([failed, answered, answered])).toBe("healthy");
  expect(providerHealthOf([]).operation("never-called").state).toBe("healthy");
});

test("the latest attempts all failed by the provider are an outage, which an answer ends", () => {
  expect(state([failed, failed, failed, answered])).toBe("outage");
  expect(state([answered, failed, failed, failed])).toBe("degraded");
  expect(state([answered, answered, answered, answered])).toBe("healthy");
});

// A provider a team registered may have the same name as another team's, and their attempts are not
// told apart: what one team's provider did must never be told to another.
test("a provider not in the catalog is not read, and is healthy", async () => {
  const read: string[] = [];
  const health = healthReader({
    catalog: new Set(["serper"]),
    read: async (provider) => {
      read.push(provider);
      return [failed, failed, failed];
    },
  });
  expect((await health("acme-api")).operation("search").state).toBe("healthy");
  expect((await health("serper")).operation("search").state).toBe("outage");
  expect(read).toEqual(["serper"]);
});
