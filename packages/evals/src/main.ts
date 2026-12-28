// Runs the evaluation tasks with `pi` against an environment of recorded providers, and says how
// each went. It costs what the model costs, so nothing runs it but a person.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startEnvironment } from "./environment";
import { parseOptions } from "./options";
import { type Arm, modelFromSettings, runPi } from "./pi";
import { loadRecordings } from "./replay";
import { tasks } from "./tasks";

interface Result {
  readonly task: string;
  readonly arm: Arm;
  readonly repeat: number;
  readonly passed: boolean;
  /** Why it was not right, or why it did not finish. */
  readonly reasons: readonly string[];
  readonly toolCalls: number;
  readonly toolErrors: number;
  /** Whether the first `call` invocation (if any) succeeded without tool/input error. */
  readonly firstCallClean: boolean | null;
  readonly tokens: number;
  readonly costUsd: number;
  readonly seconds: number;
  readonly answer: string;
  /** What the agent did, as far as is needed to see why it was wrong. */
  readonly trace: readonly {
    readonly name: string;
    readonly arguments: unknown;
    readonly result: string;
    readonly isError: boolean;
  }[];
}

function isCallTool(tool: {
  readonly name: string;
  readonly arguments: unknown;
}): boolean {
  if (tool.name === "mcp__duang__call") return true;
  if (tool.name !== "bash") return false;
  const cmd =
    typeof (tool.arguments as { command?: unknown })?.command === "string"
      ? (tool.arguments as { command: string }).command
      : "";
  return /\bduang\s+call\b/.test(cmd);
}

const root = process.env.EVALS_ROOT;
const cliFolder = process.env.EVALS_CLI_FOLDER;
if (root === undefined) throw new Error("Run it with `bun run evals`");

const asked = parseOptions(
  process.argv.slice(2),
  tasks.map((task) => task.id),
);
const setting = {
  ...asked,
  selected: tasks.filter(
    (task) => asked.taskIds.length === 0 || asked.taskIds.includes(task.id),
  ),
  model: modelFromSettings(asked.model),
};
if (asked.skill !== undefined && !existsSync(asked.skill))
  throw new Error(`There is no skill at ${asked.skill}`);
const providers = join(root, "providers");
const recordings = loadRecordings(providers);
const results: Result[] = [];

console.log(
  `${setting.selected.length} tasks, ${setting.arms.join(" and ")}, ${setting.repeat} each, with ${setting.model.provider}/${setting.model.model} at ${setting.model.thinking}${setting.skill === undefined ? ", with no skill" : `, with the skill ${setting.skill}`}\n`,
);
for (const task of setting.selected)
  for (const arm of setting.arms) {
    if (task.arms !== undefined && !task.arms.includes(arm)) continue;
    for (let repeat = 1; repeat <= setting.repeat; repeat++) {
      const started = Date.now();
      const environment = await startEnvironment(task.scenario, providers);
      let result: Result;
      try {
        const run = await runPi({
          arm,
          model: setting.model,
          duang: { origin: environment.origin, key: environment.key },
          ...(cliFolder === undefined ? {} : { cliFolder }),
          prompt: task.ask,
          timeoutMs: setting.timeoutMs,
          ...(setting.skill === undefined ? {} : { skill: setting.skill }),
          ...(setting.extensions.length === 0
            ? {}
            : { extensions: setting.extensions }),
        });
        const reasons = task.judge({
          run,
          origin: environment.origin,
          calls: await environment.calls(),
          outbound: environment.outbound,
          recordings,
          ...(run.workspace === undefined ? {} : { workspace: run.workspace }),
        });
        // A provider asked something no recording answers would have been answered with a made-up
        // refusal: the task is not a test of the agent then.
        const stray = environment.outbound.filter(
          (one) => one.answeredBy === undefined,
        );
        if (stray.length > 0)
          reasons.push(
            `the environment had no recording for ${stray.map((one) => `${one.method} ${one.url}`).join(", ")}`,
          );
        const firstCall = run.toolCalls.find(isCallTool);
        result = {
          task: task.id,
          arm,
          repeat,
          passed: reasons.length === 0,
          reasons,
          toolCalls: run.toolCalls.length,
          toolErrors: run.toolCalls.filter((call) => call.isError).length,
          firstCallClean: firstCall === undefined ? null : !firstCall.isError,
          tokens: run.tokens,
          costUsd: run.costUsd,
          seconds: (Date.now() - started) / 1000,
          answer: run.answer,
          trace: run.toolCalls.map((call) => ({
            ...call,
            result: call.result.slice(0, 600),
          })),
        };
      } catch (error) {
        result = {
          task: task.id,
          arm,
          repeat,
          passed: false,
          reasons: [
            `did not finish: ${error instanceof Error ? error.message : error}`,
          ],
          toolCalls: 0,
          toolErrors: 0,
          firstCallClean: null,
          tokens: 0,
          costUsd: 0,
          seconds: (Date.now() - started) / 1000,
          answer: "",
          trace: [],
        };
      } finally {
        await environment.stop();
      }
      results.push(result);
      console.log(
        `${result.passed ? "pass" : "FAIL"}  ${task.id}  ${arm}  #${repeat}  ${result.toolCalls} tool calls (${result.toolErrors} err)  ${result.tokens} tokens  ${result.seconds.toFixed(0)}s${result.passed ? "" : `\n      ${result.reasons.join("\n      ")}`}`,
      );
    }
  }

console.log(
  "\ntask / arm: passed of runs, tool calls, tool errors, first-call clean, tokens, seconds",
);
for (const task of setting.selected)
  for (const arm of setting.arms) {
    const own = results.filter(
      (one) => one.task === task.id && one.arm === arm,
    );
    if (own.length === 0) continue;
    const mean = (pick: (one: Result) => number) =>
      (own.reduce((sum, one) => sum + pick(one), 0) / own.length).toFixed(1);
    const measured = own.filter((one) => one.firstCallClean !== null);
    const cleanText =
      measured.length === 0
        ? "n/a"
        : `${measured.filter((one) => one.firstCallClean).length}/${measured.length}`;
    console.log(
      `${task.id} / ${arm}: ${own.filter((one) => one.passed).length} of ${own.length}, ${mean((one) => one.toolCalls)}, ${mean((one) => one.toolErrors)}, ${cleanText}, ${mean((one) => one.tokens)}, ${mean((one) => one.seconds)}`,
    );
  }
for (const arm of setting.arms) {
  const own = results.filter((one) => one.arm === arm);
  const measured = own.filter((one) => one.firstCallClean !== null);
  const cleanPct =
    measured.length === 0
      ? "n/a"
      : `${((measured.filter((one) => one.firstCallClean).length / measured.length) * 100).toFixed(0)}%`;
  const totalTokens = own.reduce((sum, one) => sum + one.tokens, 0);
  const totalErrors = own.reduce((sum, one) => sum + one.toolErrors, 0);
  console.log(
    `\nSummary [${arm}]: ${own.filter((one) => one.passed).length}/${own.length} passed | first-call clean ${cleanPct} | ${totalErrors} tool errors | ${totalTokens} total tokens`,
  );
}
const folder = join(root, "packages/evals/results");
mkdirSync(folder, { recursive: true });
const file = join(
  folder,
  `${new Date().toISOString().replaceAll(":", "-")}.json`,
);
writeFileSync(
  file,
  JSON.stringify(
    { model: setting.model, skill: setting.skill ?? null, results },
    null,
    2,
  ),
);
console.log(`\nWritten to ${file}`);
process.exit(results.every((one) => one.passed) ? 0 : 1);
