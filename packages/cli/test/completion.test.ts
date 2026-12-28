import { expect, test } from "vitest";
import { Machine } from "./support";

function signedIn(): Machine {
  const machine = new Machine();
  machine.asJson = false;
  machine.env = {
    ...machine.env,
    DUANG_API_KEY: "duang_test_key",
  };
  return machine;
}

test("completion outputs bash, zsh, and fish scripts and rejects unknown shells", async () => {
  const machine = signedIn();

  const zsh = await machine.command("completion", "zsh");
  expect(zsh.exit).toBe(0);
  expect(zsh.stdout).toContain("#compdef duang");
  expect(zsh.stdout).toContain("duang __complete --");

  const bash = await machine.command("completion", "bash");
  expect(bash.exit).toBe(0);
  expect(bash.stdout).toContain("complete -F _duang_completions duang");

  const fish = await machine.command("completion", "fish");
  expect(fish.exit).toBe(0);
  expect(fish.stdout).toContain("complete -c duang");

  const bad = await machine.command("completion", "powershell");
  expect(bad.exit).toBe(2);
  expect(bad.stderr).toContain('Unknown shell "powershell"');
});

test("__complete suggests commands, subcommands, flags, enums, and cached catalog targets while staying hidden from manifest", async () => {
  const machine = signedIn();

  // Hidden from manifest
  const manifest = await machine.command("manifest", "--json");
  expect(manifest.exit).toBe(0);
  const names = (manifest.json().commands as { name: string }[]).map(
    (c) => c.name,
  );
  expect(names).toContain("completion");
  expect(names).toContain("accounts connect");
  expect(names).not.toContain("__complete");

  // Top-level commands
  const top = await machine.command("__complete", "--", "ca");
  expect(top.exit).toBe(0);
  expect(top.stdout.trim().split("\n")).toEqual(["call", "calls"]);

  // Subcommands
  const accountsSub = await machine.command("__complete", "--", "accounts", "");
  expect(accountsSub.exit).toBe(0);
  expect(accountsSub.stdout.trim().split("\n")).toEqual(["connect", "list"]);

  // Enum values for --state
  const states = await machine.command(
    "__complete",
    "--",
    "calls",
    "list",
    "--state",
    "f",
  );
  expect(states.exit).toBe(0);
  expect(states.stdout.trim()).toBe("failed");

  // Catalog targets fetched once and cached for subsequent completions
  machine.answers.push({
    status: 200,
    body: {
      topics: [
        {
          topic: "crypto",
          title: "Crypto",
          summary: "Crypto",
          capabilities: [{ id: "crypto.candles", summary: "Candles" }],
          providers: [{ name: "binance", title: "Binance", kind: "data" }],
        },
      ],
    },
  });

  const capComplete = await machine.command("__complete", "--", "call", "cr");
  expect(capComplete.exit).toBe(0);
  expect(capComplete.stdout.trim()).toBe("crypto.candles");
  expect(machine.seen).toHaveLength(1);

  // Second call hits cache with zero extra network calls
  const provComplete = await machine.command(
    "__complete",
    "--",
    "accounts",
    "connect",
    "bi",
  );
  expect(provComplete.exit).toBe(0);
  expect(provComplete.stdout.trim()).toBe("binance");
  expect(machine.seen).toHaveLength(1);
});
