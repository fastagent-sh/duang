import { describe, expect, test } from "vitest";
import { extractSkillVersion, stampSkillVersion } from "../src/skill";
import { Machine } from "./support";

const SAMPLE_SKILL = `---
name: duang
description: "Test duang skill."
metadata:
  author: duang
---

# duang

Use duang.
`;

const SAMPLE_REF = `# The duang Command Line

Reference content.
`;

function skillMachine(version = "0.2.0"): Machine {
  const m = new Machine();
  m.homeDir = "/home/alice";
  m.cliVersion = version;
  m.bundledSkill = { skillMd: SAMPLE_SKILL, commandLineRefMd: SAMPLE_REF };
  return m;
}

describe("duang skill", () => {
  test("sync installs into ~/.agents/skills/duang by default when nothing is installed yet", async () => {
    const m = skillMachine("0.2.0");
    const res = await m.command("skill", "sync");
    expect(res.exit).toBe(0);
    expect(res.stderr).toBe("");
    expect(res.json()).toEqual({
      version: "0.2.0",
      synced: [
        {
          dir: "/home/alice/.agents/skills/duang",
          previous_version: null,
          files: ["SKILL.md", "references/command-line.md"],
        },
      ],
    });
    const writtenSkill = m.files["/home/alice/.agents/skills/duang/SKILL.md"];
    expect(writtenSkill).toBeDefined();
    expect(extractSkillVersion(writtenSkill as string)).toBe("0.2.0");
    expect(
      m.files["/home/alice/.agents/skills/duang/references/command-line.md"],
    ).toBe(SAMPLE_REF);
    expect(
      m.files["/home/alice/.claude/skills/duang/SKILL.md"],
    ).toBeUndefined();
  });

  test("sync refreshes only already-installed default directories unless --all is passed", async () => {
    const m = skillMachine("0.2.0");
    m.files["/home/alice/.claude/skills/duang/SKILL.md"] = stampSkillVersion(
      SAMPLE_SKILL,
      "0.1.6",
    );

    const res = await m.command("skill", "sync");
    expect(res.exit).toBe(0);
    expect(res.json()).toEqual({
      version: "0.2.0",
      synced: [
        {
          dir: "/home/alice/.claude/skills/duang",
          previous_version: "0.1.6",
          files: ["SKILL.md", "references/command-line.md"],
        },
      ],
    });
    expect(
      extractSkillVersion(
        m.files["/home/alice/.claude/skills/duang/SKILL.md"] as string,
      ),
    ).toBe("0.2.0");
    expect(
      m.files["/home/alice/.agents/skills/duang/SKILL.md"],
    ).toBeUndefined();

    const allRes = await m.command("skill", "sync", "--all");
    expect(allRes.exit).toBe(0);
    expect(
      allRes.json().synced.map((entry: { dir: string }) => entry.dir),
    ).toEqual([
      "/home/alice/.agents/skills/duang",
      "/home/alice/.claude/skills/duang",
    ]);
  });

  test("sync supports explicit --dir and refuses combining --dir with --all", async () => {
    const m = skillMachine("0.2.0");
    const custom = await m.command(
      "skill",
      "sync",
      "--dir",
      "./workspace/.agents/skills/duang",
    );
    expect(custom.exit).toBe(0);
    expect(m.files["./workspace/.agents/skills/duang/SKILL.md"]).toBeDefined();

    const conflict = await m.command(
      "skill",
      "sync",
      "--dir",
      "./custom",
      "--all",
    );
    expect(conflict.exit).toBe(2);
  });

  test("check reports outdated, up_to_date, unversioned, and not_installed states", async () => {
    const m = skillMachine("0.2.0");
    m.files["/home/alice/.agents/skills/duang/SKILL.md"] = stampSkillVersion(
      SAMPLE_SKILL,
      "0.1.6",
    );
    m.files["/home/alice/.claude/skills/duang/SKILL.md"] = stampSkillVersion(
      SAMPLE_SKILL,
      "0.2.0",
    );

    const res = await m.command("skill", "check");
    expect(res.exit).toBe(0);
    expect(res.stderr).toBe("");
    expect(res.json()).toEqual({
      cli_version: "0.2.0",
      installs: [
        {
          dir: "/home/alice/.agents/skills/duang",
          installed_version: "0.1.6",
          status: "outdated",
        },
        {
          dir: "/home/alice/.claude/skills/duang",
          installed_version: "0.2.0",
          status: "up_to_date",
        },
      ],
    });

    const missing = await m.command("skill", "check", "--dir", "/tmp/missing");
    expect(missing.exit).toBe(0);
    expect(missing.json().installs).toEqual([
      {
        dir: "/tmp/missing",
        installed_version: null,
        status: "not_installed",
      },
    ]);
  });

  test("regular commands write a stderr-only drift hint when a local skill is older than CLI without polluting --json stdout", async () => {
    const m = skillMachine("0.2.0");
    m.env.DUANG_API_KEY = "duang_test_key";
    m.files["/home/alice/.agents/skills/duang/SKILL.md"] = stampSkillVersion(
      SAMPLE_SKILL,
      "0.1.6",
    );
    m.answers.push({
      status: 200,
      body: { team_id: "team-1", team_name: "Acme", key_id: "key-1" },
    });

    const res = await m.command("whoami");
    expect(res.exit).toBe(0);
    // stdout must remain valid JSON with zero drift-note pollution.
    expect(res.json()).toMatchObject({
      api_url: "https://duang.test",
      key_id: "key-1",
      source: "environment",
      team_id: "team-1",
      team_name: "Acme",
    });
    expect(res.stderr).toContain("0.1.6");
    expect(res.stderr).toContain("0.2.0");
    expect(res.stderr).toContain("duang skill sync");

    // After syncing, subsequent commands emit no stderr drift note.
    await m.command("skill", "sync");
    m.answers.push({
      status: 200,
      body: { team_id: "team-1", team_name: "Acme", key_id: "key-1" },
    });
    const clean = await m.command("whoami");
    expect(clean.exit).toBe(0);
    expect(clean.stderr).toBe("");
  });

  test("unversioned local installs report clean text, trigger drift hints, and show unversioned -> version on sync", async () => {
    const m = skillMachine("0.2.0");
    m.asJson = false;
    m.env.DUANG_API_KEY = "duang_test_key";
    m.files["/home/alice/.agents/skills/duang/SKILL.md"] = SAMPLE_SKILL;

    const checked = await m.command("skill", "check");
    expect(checked.exit).toBe(0);
    expect(checked.stdout).toContain(
      "/home/alice/.agents/skills/duang: unversioned",
    );
    expect(checked.stdout).not.toContain("unversioned (unversioned)");
    expect(checked.stdout).toContain("duang skill sync");

    m.asJson = true;
    m.answers.push({
      status: 200,
      body: { team_id: "team-1", team_name: "Acme", key_id: "key-1" },
    });
    const whoami = await m.command("whoami");
    expect(whoami.exit).toBe(0);
    expect(whoami.json().team_id).toBe("team-1");
    expect(whoami.stderr).toContain("unversioned");
    expect(whoami.stderr).toContain("duang skill sync");

    m.asJson = false;
    const synced = await m.command("skill", "sync");
    expect(synced.exit).toBe(0);
    expect(synced.stdout).toContain("unversioned -> 0.2.0");
    expect(synced.stdout).not.toContain("(installed)");
  });
});
