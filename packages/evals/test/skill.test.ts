import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const skillsRoot = join(
  fileURLToPath(new URL("../../../", import.meta.url)),
  "skills",
);

const skillDirs = readdirSync(skillsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const ALLOWED_FRONTMATTER_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

/**
 * Parses YAML frontmatter using Bun's real YAML parser so syntax bugs (such as an unquoted `: `
 * inside `description`, which causes strict clients like pi to silently drop the skill) fail fast.
 */
function parseYamlFrontmatter(front: string): Record<string, unknown> {
  const out = execFileSync(
    "bun",
    [
      "-e",
      "const raw = await Bun.stdin.text(); console.log(JSON.stringify(Bun.YAML.parse(raw)));",
    ],
    { input: front, encoding: "utf8" },
  );
  const parsed = JSON.parse(out) as unknown;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Frontmatter did not parse to a YAML mapping");
  }
  return parsed as Record<string, unknown>;
}

function loadSkill(dirName: string) {
  const file = join(skillsRoot, dirName, "SKILL.md");
  const text = readFileSync(file, "utf8");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  const front = match?.[1] ?? "";
  const body = match?.[2] ?? "";
  return { file, text, match, front, body };
}

// Follows https://agentskills.io/specification: strict YAML frontmatter, allowed top-level keys,
// matching directory name, length limits, and progressive disclosure (<= 500 lines, one-level refs).
test("every skill in skills/ conforms to the Agent Skills specification with valid YAML", () => {
  expect(skillDirs).toContain("duang");
  for (const dirName of skillDirs) {
    const { text, match, front } = loadSkill(dirName);
    expect(match, `${dirName}: missing YAML frontmatter`).not.toBeNull();
    expect(front.startsWith("\n"), `${dirName}: leading blank line`).toBe(
      false,
    );
    const data = parseYamlFrontmatter(front);
    for (const key of Object.keys(data)) {
      expect(
        ALLOWED_FRONTMATTER_KEYS.has(key),
        `${dirName}: unexpected key ${key}`,
      ).toBe(true);
    }
    expect(data.name, `${dirName}: name must match directory`).toBe(dirName);
    expect(String(data.name)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(typeof data.description, `${dirName}: description string`).toBe(
      "string",
    );
    const description = data.description as string;
    expect(description.length, `${dirName}: empty description`).toBeGreaterThan(
      0,
    );
    expect(
      description.length,
      `${dirName}: description exceeds 1024 chars`,
    ).toBeLessThanOrEqual(1024);
    if (data.compatibility !== undefined) {
      expect(typeof data.compatibility).toBe("string");
      expect((data.compatibility as string).length).toBeLessThanOrEqual(500);
    }
    expect(text.split("\n").length).toBeLessThanOrEqual(500);
  }
});

test("every reference file pointed to by any skill exists one level deep", () => {
  let duangRefs = 0;
  for (const dirName of skillDirs) {
    const { file, body } = loadSkill(dirName);
    const references = [...body.matchAll(/`(references\/[^`\s]+)`/g)].map(
      (entry) => entry[1] as string,
    );
    if (dirName === "duang") duangRefs = references.length;
    for (const reference of references) {
      expect(reference).toMatch(/^references\/[a-z0-9-]+\.md$/);
      expect(() =>
        readFileSync(join(file, "..", reference), "utf8"),
      ).not.toThrow();
    }
  }
  expect(duangRefs).toBeGreaterThan(0);
});
