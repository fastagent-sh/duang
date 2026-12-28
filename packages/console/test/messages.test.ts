import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const SRC_DIR = fileURLToPath(new URL("../src", import.meta.url));

function loadMessages(file: string): Record<string, string> {
  const raw = JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../messages/${file}`, import.meta.url)),
      "utf8",
    ),
  ) as Record<string, string>;
  const { $schema: _, ...rest } = raw;
  return rest;
}

function readAllSourceText(dir: string): string {
  const chunks: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "paraglide") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      chunks.push(readAllSourceText(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      chunks.push(readFileSync(full, "utf8"));
    }
  }
  return chunks.join("\n");
}

test("en and zh-cn console message catalogs have identical non-empty keys and zero unused keys", () => {
  const en = loadMessages("en.json");
  const zh = loadMessages("zh-cn.json");

  const enKeys = Object.keys(en).sort();
  const zhKeys = Object.keys(zh).sort();
  expect(zhKeys).toEqual(enKeys);

  for (const key of enKeys) {
    expect(en[key]?.trim().length, `empty en: ${key}`).toBeGreaterThan(0);
    expect(zh[key]?.trim().length, `empty zh-cn: ${key}`).toBeGreaterThan(0);
  }

  const corpus = readAllSourceText(SRC_DIR);
  const unused = enKeys.filter((key) => !corpus.includes(key));
  expect(unused).toEqual([]);

  const disallowed = /金库|封存|智能体|续跑|顺位|透传|货盘|自称|凭证|吊销/;
  const badZh = zhKeys.filter((key) => disallowed.test(zh[key] ?? ""));
  expect(badZh).toEqual([]);
});
