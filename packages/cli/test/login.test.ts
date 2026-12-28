import { expect, test } from "vitest";
import { ASKED, ISSUED, Machine, refusal } from "./support";

async function asked(machine: Machine): Promise<string> {
  machine.answers.push(ASKED);
  const ran = await machine.command("login", "--request");
  return ran.json().ticket as string;
}

test("what the server is asked, and what is kept of its answer, is for one origin", async () => {
  const machine = new Machine();
  await asked(machine);
  expect(machine.seen[0]).toMatchObject({
    method: "POST",
    url: "https://duang.test/api/auth/device/code",
    authorization: null,
    redirect: "manual",
  });
  const kept = JSON.parse(machine.file ?? "{}");
  expect(Object.keys(kept.origins)).toEqual(["https://duang.test"]);
});

test("the key is saved before it is reported, and the report never carries it", async () => {
  const machine = new Machine();
  const ticket = await asked(machine);
  machine.clock += 6_000;
  machine.answers.push(ISSUED);
  const ran = await machine.command("login", "--check", ticket);
  expect(ran.stdout).not.toContain("duang_the-key");
  expect(machine.file).toContain("duang_the-key");
  expect(ran.json()).toEqual({
    status: "authorized",
    team_id: "team-1",
    team_name: "Acme",
    key_id: "key-1",
  });
});

test("a key that cannot be kept is not reported as kept", async () => {
  const machine = new Machine();
  const ticket = await asked(machine);
  machine.clock += 6_000;
  machine.answers.push(ISSUED);
  machine.failWrites = true;
  const ran = await machine.command("login", "--check", ticket);
  expect(ran.exit).toBe(1);
  expect(ran.stdout).toBe("");
  expect(ran.errorJson().error.code).toBe("storage");
  expect(ran.errorJson().error.message).toContain("key-1");
  expect(ran.stderr).not.toContain("duang_the-key");
  expect(machine.file).not.toContain("duang_the-key");
});

test("a request that was spent is not tried again, and the person is told what may be left", async () => {
  const machine = new Machine();
  const ticket = await asked(machine);
  machine.clock += 6_000;
  machine.answers.push(refusal("invalid_grant"));
  const ran = await machine.command("login", "--check", ticket);
  expect(ran.exit).toBe(1);
  expect(ran.stdout).toBe("");
  expect(ran.errorJson().error.message).toMatch(/revoke it in the console/);
  expect((await machine.command("login", "--check", ticket)).exit).toBe(2);
});

test("a redirect is not followed, so a key never leaves with it", async () => {
  const machine = new Machine();
  await machine.command("login", "--request");
  machine.answers = [];
  machine.env.DUANG_API_KEY = "duang_the-key";
  machine.answers.push({
    status: 302,
    headers: { location: "https://evil.test/" },
  });
  const ran = await machine.command("whoami");
  expect(ran.exit).toBe(1);
  expect(machine.seen.map((seen) => seen.url)).not.toContain(
    "https://evil.test/",
  );
  expect(machine.seen.at(-1)?.redirect).toBe("manual");
});

test("a server that is not https is refused unless it is on this machine", async () => {
  const machine = new Machine();
  machine.env.DUANG_API_URL = "http://duang.test";
  expect((await machine.command("whoami")).exit).toBe(2);
  machine.env.DUANG_API_URL = "https://duang.test/api";
  expect((await machine.command("whoami")).exit).toBe(2);
  machine.env.DUANG_API_URL = "https://user:secret@duang.test";
  expect((await machine.command("whoami")).exit).toBe(2);
  // An explicit empty `--api-url ""` is refused, while empty/unset DUANG_API_URL defaults to hosted duang.
  const emptyFlag = await machine.command("whoami", "--api-url", "");
  expect(emptyFlag.exit).toBe(2);
  expect(emptyFlag.stdout).toBe("");
  expect(emptyFlag.errorJson().error.message).toMatch(/DUANG_API_URL/);
  machine.env.DUANG_API_URL = "";
  machine.answers.push(ASKED);
  expect((await machine.command("login", "--request")).exit).toBe(0);
  expect(machine.seen.at(-1)?.url).toBe(
    "https://api.duang.ai/api/auth/device/code",
  );
  machine.env.DUANG_API_URL = undefined;
  machine.answers.push(ASKED);
  expect((await machine.command("login", "--request")).exit).toBe(0);
  expect(machine.seen.at(-1)?.url).toBe(
    "https://api.duang.ai/api/auth/device/code",
  );
  // On this machine it may be http, and is told by --api-url as well.
  machine.answers.push(ASKED);
  expect(
    (
      await machine.command(
        "login",
        "--request",
        "--api-url",
        "http://127.0.0.1:3000",
      )
    ).exit,
  ).toBe(0);
  expect(machine.seen.at(-1)?.url).toMatch(/^http:\/\/127\.0\.0\.1:3000\//);
  expect(machine.seen).toHaveLength(3);
});

test("a person at a terminal reads sentences, and a program reads one JSON object", async () => {
  const machine = new Machine();
  machine.tty = true;
  machine.answers.push(ASKED);
  const human = await machine.command("login", "--request");
  expect(human.stdout).toContain("ABCD2345");
  expect(() => JSON.parse(human.stdout)).toThrow();
  // A program that did not ask for JSON still gets what it needs to finish the sign-in.
  expect(human.stdout).toMatch(/duang login --check tk_\S+/);
  machine.answers.push(ASKED);
  const program = await machine.command("login", "--request", "--json");
  expect(JSON.parse(program.stdout).status).toBe("pending");
  expect(program.stdout.trim().split("\n")).toHaveLength(1);
});

// An agent runs each command in a shell of its own, which keeps no DUANG_API_URL: a machine signed
// in to a server of its own would otherwise send every later command to the hosted duang.
test("the server signed in to is the one later commands and --check use, until it is signed out of", async () => {
  const machine = new Machine();
  machine.env = {};
  machine.answers.push(ASKED);
  const { ticket } = (
    await machine.command(
      "login",
      "--request",
      "--api-url",
      "https://self.test",
    )
  ).json();
  machine.clock += 6_000;
  machine.answers.push(ISSUED);
  expect((await machine.command("login", "--check", ticket)).exit).toBe(0);
  machine.answers.push({
    status: 200,
    body: { team_id: "team-1", key_id: "key-1" },
  });
  expect((await machine.command("whoami")).json()).toMatchObject({
    api_url: "https://self.test",
  });
  expect(machine.seen.map((seen) => new URL(seen.url).origin)).toEqual([
    "https://self.test",
    "https://self.test",
    "https://self.test",
  ]);
  machine.answers.push({ status: 204 });
  await machine.command("logout");
  machine.answers.push(ASKED);
  await machine.command("login", "--request");
  expect(machine.seen.at(-1)?.url).toBe(
    "https://api.duang.ai/api/auth/device/code",
  );
});

// A key given in the environment is for the server it was made at, which the machine's sign-in
// does not say: it is never sent to the server last signed in to.
test("a key given in DUANG_API_KEY does not go to the server last signed in to", async () => {
  const machine = new Machine();
  machine.env = {};
  machine.answers.push(ASKED);
  const { ticket } = (
    await machine.command(
      "login",
      "--request",
      "--api-url",
      "https://self.test",
    )
  ).json();
  machine.clock += 6_000;
  machine.answers.push(ISSUED);
  await machine.command("login", "--check", ticket);
  machine.env = { DUANG_API_KEY: "duang_from-env" };
  machine.answers.push({
    status: 200,
    body: {
      team_id: "team-2",
      team_name: "Acme",
      key_id: "key-2",
      balance_usd: "12.50",
    },
  });
  const whoJson = await machine.command("whoami");
  expect(machine.seen.at(-1)).toMatchObject({
    url: "https://api.duang.ai/v1/whoami",
    authorization: "Bearer duang_from-env",
  });
  expect(whoJson.json()).toMatchObject({
    team_id: "team-2",
    team_name: "Acme",
    key_id: "key-2",
    balance_usd: "12.50",
  });
  machine.tty = true;
  machine.answers.push({
    status: 200,
    body: {
      team_id: "team-2",
      team_name: "Acme",
      key_id: "key-2",
      balance_usd: "12.50",
    },
  });
  const whoText = await machine.command("whoami");
  expect(whoText.stdout).toContain("Acme");
  expect(whoText.stdout).toContain("balance $12.50");
});

test("interrupting interactive login exits 130 with a --check hint and refuses --request --no-browser", async () => {
  const machine = new Machine();
  const conflict = await machine.command("login", "--request", "--no-browser");
  expect(conflict.exit).toBe(2);
  expect(conflict.errorJson().error.message).toContain("--no-browser");

  machine.tty = true;
  machine.interruptOnSleep = 1;
  machine.answers.push(ASKED);
  const interrupted = await machine.command("login", "--no-browser");
  expect(interrupted.exit).toBe(130);
  expect(machine.sleepAborted).toBe(true);
  expect(interrupted.stdout).toBe("");
  expect(interrupted.stderr).toContain("duang login --check tk_");
});

test("a command that needs a sign-in says how a program signs in, in commands it can run", async () => {
  const machine = new Machine();
  const refused = await machine.command("discover");
  expect(refused.exit).toBe(4);
  const error = JSON.parse(refused.stderr).error;
  expect(error.code).toBe("sign_in");
  expect(error.user_action.instructions[0]).toBe(
    "duang login --request --open --json",
  );
  expect(error.message).toContain("duang login --check <ticket> --json");
});

test("interactive login shows the one-time code first and opens the browser only after Enter", async () => {
  const machine = new Machine();
  machine.tty = true;
  let pressEnter!: () => void;
  const enterPressed = new Promise<boolean>((resolve) => {
    pressEnter = () => resolve(true);
  });
  machine.waitForEnter = () => enterPressed;
  machine.answers.push(
    ASKED,
    () => {
      // At the first poll before Enter, the browser must not have stolen focus yet.
      expect(machine.opened).toEqual([]);
      pressEnter();
      return { status: 400, body: { error: "authorization_pending" } };
    },
    () => {
      // After Enter is pressed, the browser has been opened before approval finishes.
      expect(machine.opened).toEqual([
        "https://duang.test/device?user_code=ABCD2345",
      ]);
      return ISSUED;
    },
  );

  const result = await machine.command("login");
  expect(result.exit).toBe(0);
  expect(result.stderr).toContain("One-time code: ABCD2345");
  expect(result.stderr).toContain(
    "Press Enter to open https://duang.test/device?user_code=ABCD2345 in your browser",
  );
  expect(result.stderr.indexOf("One-time code:")).toBeLessThan(
    result.stderr.indexOf("Press Enter to open"),
  );
  expect(machine.opened).toEqual([
    "https://duang.test/device?user_code=ABCD2345",
  ]);
});

test("interactive login finishes cleanly without opening the browser if approved before Enter", async () => {
  const machine = new Machine();
  machine.tty = true;
  let enterAborted = false;
  machine.waitForEnter = (signal) =>
    new Promise<boolean>((resolve) => {
      signal?.addEventListener(
        "abort",
        () => {
          enterAborted = true;
          resolve(false);
        },
        { once: true },
      );
    });
  machine.answers.push(ASKED, ISSUED);

  const result = await machine.command("login");
  expect(result.exit).toBe(0);
  expect(enterAborted).toBe(true);
  expect(machine.opened).toEqual([]);
});
