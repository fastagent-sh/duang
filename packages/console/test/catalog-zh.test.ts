import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { definitions } from "../../../capabilities/index";
import {
  CAPABILITIES_ZH,
  PROVIDERS_ZH,
  SUBJECTS_ZH,
  TOPICS_ZH,
} from "../src/catalog-zh";
import { TOPICS } from "../src/connections/topics";
import { SUBJECTS } from "../src/sources/subjects";

const PROVIDERS_DIR = fileURLToPath(
  new URL("../../../providers", import.meta.url),
);

function actualProviderNames(): readonly string[] {
  return readdirSync(PROVIDERS_DIR, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(PROVIDERS_DIR, entry.name, "provider.ts")),
    )
    .map((entry) => entry.name)
    .sort();
}

test("every catalog capability has non-empty Chinese title and summary without orphans", () => {
  const actual = new Set(definitions.map((c) => c.name));
  const translated = new Set(Object.keys(CAPABILITIES_ZH));

  const missing = [...actual].filter((name) => !translated.has(name)).sort();
  const extra = [...translated].filter((name) => !actual.has(name)).sort();

  expect(missing).toEqual([]);
  expect(extra).toEqual([]);

  for (const [name, entry] of Object.entries(CAPABILITIES_ZH)) {
    expect(entry.title.trim().length, `empty title: ${name}`).toBeGreaterThan(
      0,
    );
    expect(
      entry.summary.trim().length,
      `empty summary: ${name}`,
    ).toBeGreaterThan(0);
  }
});

test("every catalog provider has non-empty Chinese title and summary without orphans", () => {
  const actual = new Set(actualProviderNames());
  const translated = new Set(Object.keys(PROVIDERS_ZH));

  const missing = [...actual].filter((name) => !translated.has(name)).sort();
  const extra = [...translated].filter((name) => !actual.has(name)).sort();

  expect(missing).toEqual([]);
  expect(extra).toEqual([]);

  for (const [name, entry] of Object.entries(PROVIDERS_ZH)) {
    expect(entry.title.trim().length, `empty title: ${name}`).toBeGreaterThan(
      0,
    );
    expect(
      entry.summary.trim().length,
      `empty summary: ${name}`,
    ).toBeGreaterThan(0);
  }
});

test("every subject and topic has a non-empty Chinese label", () => {
  for (const subject of Object.keys(SUBJECTS) as (keyof typeof SUBJECTS)[]) {
    expect(SUBJECTS_ZH[subject].trim().length, subject).toBeGreaterThan(0);
  }
  for (const topic of TOPICS) {
    expect(TOPICS_ZH[topic].trim().length, topic).toBeGreaterThan(0);
  }
});
