import {
  type CapabilityMeta,
  type OperationMeta,
  PROVIDER_KINDS,
  type ProviderAsk,
  type ProviderKind,
  type ProviderMeta,
  SUBJECTS,
  TOPICS,
  type Topic,
} from "../definition/definition";
import { hasControl } from "../definition/match";
import { jsonProblem } from "../request/input";

const TITLE_MAX = 64;
const GROUP_MAX = 40;
const SUMMARY_MAX = 140;
const DESCRIPTION_MAX = 1000;
const NOTES_MAX = 5;
const NOTE_MAX = 300;
const STEPS_MAX = 5;
const STEP_MAX = 200;
const ASK_MAX = 3;
const ASK_LENGTH = 200;
const SAMPLE_MAX = 12_000;
const REPLY_MAX = 2000;
const LIMITS_MAX = 5;
const LIMIT_LENGTH = 200;
const EXAMPLES_MAX = 3;
// A logo travels in every list of providers, so it is small.
const LOGO_MAX = 16_000;
const LOGO_ADDRESS =
  /^data:image\/(?:svg\+xml|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Checks what a provider tells of itself, which is words and addresses to send people to. */
export function checkProviderMeta(
  meta: ProviderMeta | undefined,
): ProviderMeta | undefined {
  if (meta === undefined) return undefined;
  only(
    meta,
    [
      "title",
      "summary",
      "topics",
      "kind",
      "logo",
      "homepage",
      "documentation",
      "ask",
      "limits",
      "keySource",
    ],
    "meta",
  );
  const title = line(meta.title, TITLE_MAX, "meta title");
  const summary =
    meta.summary === undefined
      ? undefined
      : line(meta.summary, SUMMARY_MAX, "meta summary");
  const topics =
    meta.topics === undefined
      ? undefined
      : checkTopics(meta.topics, "meta topics");
  const kind = meta.kind;
  if (
    kind !== undefined &&
    !(PROVIDER_KINDS as readonly unknown[]).includes(kind)
  )
    throw new Error(`meta kind is one of ${PROVIDER_KINDS.join(", ")}`);
  const logo = meta.logo;
  if (
    logo !== undefined &&
    (typeof logo !== "string" ||
      logo.length > LOGO_MAX ||
      !LOGO_ADDRESS.test(logo))
  )
    throw new Error(
      `meta logo is a base64 svg or png data address of up to ${LOGO_MAX} characters`,
    );
  const homepage = address(meta.homepage, "meta homepage");
  const documentation = address(meta.documentation, "meta documentation");
  const ask = checkAsk(meta.ask);
  const limits = sentences(
    meta.limits,
    LIMITS_MAX,
    LIMIT_LENGTH,
    "meta limits",
  );
  const found = {
    title,
    ...(summary === undefined ? {} : { summary }),
    ...(topics === undefined ? {} : { topics }),
    ...(kind === undefined ? {} : { kind: kind as ProviderKind }),
    ...(logo === undefined ? {} : { logo }),
    ...(homepage === undefined ? {} : { homepage }),
    ...(documentation === undefined ? {} : { documentation }),
    ...(ask === undefined ? {} : { ask }),
    ...(limits === undefined ? {} : { limits }),
  };
  if (meta.keySource === undefined) return found;
  only(meta.keySource, ["url", "steps"], "meta keySource");
  const { url, steps } = meta.keySource;
  if (!isHttpsAddress(url)) throw new Error("meta keySource url is https");
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > STEPS_MAX)
    throw new Error(`meta keySource steps are one to ${STEPS_MAX}`);
  return {
    ...found,
    keySource: {
      url,
      steps: steps.map((step) => line(step, STEP_MAX, "meta keySource step")),
    },
  };
}

/** Checks what an operation tells an agent of itself. */
export function checkOperationMeta(meta: OperationMeta): OperationMeta {
  only(meta, ["summary", "description", "notes", "group"], "operation meta");
  const checked = operationMeta(meta);
  if (meta.group === undefined) return checked;
  return { ...checked, group: line(meta.group, GROUP_MAX, "operation group") };
}

/** Checks what a capability tells of itself: what it does, and what a person asks for it by. */
export function checkCapabilityMeta(meta: CapabilityMeta): CapabilityMeta {
  only(
    meta,
    ["title", "topics", "subject", "summary", "description", "notes"],
    "capability meta",
  );
  const title = line(meta.title, TITLE_MAX, "capability title");
  const topics = checkTopics(meta.topics, "capability topics");
  if (!(SUBJECTS as readonly unknown[]).includes(meta.subject))
    throw new Error(`capability subject is one of ${SUBJECTS.join(", ")}`);
  return { title, topics, subject: meta.subject, ...operationMeta(meta) };
}

function operationMeta(meta: OperationMeta): OperationMeta {
  const summary = line(meta.summary, SUMMARY_MAX, "operation summary");
  const description = text(
    meta.description,
    DESCRIPTION_MAX,
    "operation description",
  );
  if (meta.notes === undefined) return { summary, description };
  if (
    !Array.isArray(meta.notes) ||
    meta.notes.length === 0 ||
    meta.notes.length > NOTES_MAX
  )
    throw new Error(`operation notes are one to ${NOTES_MAX}`);
  return {
    summary,
    description,
    notes: meta.notes.map((note) => line(note, NOTE_MAX, "operation note")),
  };
}

function checkAsk(
  value: readonly ProviderAsk[] | undefined,
): readonly ProviderAsk[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > ASK_MAX)
    throw new Error(`meta ask is one to ${ASK_MAX} asks`);
  return value.map((one) => {
    only(one, ["say", "operation", "sample", "reply"], "meta ask");
    const say = line(one.say, ASK_LENGTH, "meta ask say");
    const operation = line(one.operation, 64, "meta ask operation");
    const reply =
      one.reply === undefined
        ? undefined
        : text(one.reply, REPLY_MAX, "meta ask reply");
    if (one.sample === undefined) {
      if (reply !== undefined)
        throw new Error(
          "meta ask has a reply only for what it has a sample of",
        );
      return { say, operation };
    }
    only(one.sample, ["recorded_at", "input", "body"], "meta ask sample");
    const { recorded_at: recordedAt, input, body } = one.sample;
    if (
      (recordedAt !== undefined && typeof recordedAt !== "string") ||
      jsonProblem(input) ||
      jsonProblem(body) ||
      JSON.stringify(body).length > SAMPLE_MAX
    )
      throw new Error(
        `meta ask sample is JSON of up to ${SAMPLE_MAX} characters`,
      );
    return {
      say,
      operation,
      sample: {
        ...(recordedAt === undefined ? {} : { recorded_at: recordedAt }),
        input,
        body,
      },
      ...(reply === undefined ? {} : { reply }),
    };
  });
}

/** A few sentences, one line each. */
function sentences(
  value: readonly string[] | undefined,
  most: number,
  length: number,
  what: string,
): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > most)
    throw new Error(`${what} is one to ${most} sentences`);
  return value.map((one) => line(one, length, what));
}

function checkTopics(value: unknown, what: string): readonly Topic[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    new Set(value).size !== value.length ||
    !value.every((one) => (TOPICS as readonly unknown[]).includes(one))
  )
    throw new Error(
      `${what} are one or more, each once, of ${TOPICS.join(", ")}`,
    );
  return value as Topic[];
}

/**
 * Checks how many examples an operation has and what each is made of. That each is an input the
 * operation accepts is checked by the caller, which has the compiled operation.
 */
export function checkExamples<Example extends { readonly input: object }>(
  examples: readonly Example[] | undefined,
): readonly Example[] | undefined {
  if (examples === undefined) return undefined;
  if (
    !Array.isArray(examples) ||
    examples.length === 0 ||
    examples.length > EXAMPLES_MAX
  )
    throw new Error(`examples are one to ${EXAMPLES_MAX}`);
  return examples.map((example) => {
    only(example, ["input"], "example");
    return example;
  });
}

function line(value: unknown, max: number, what: string): string {
  if (
    typeof value !== "string" ||
    value.trim() !== value ||
    value === "" ||
    value.length > max ||
    hasControl(value)
  )
    throw new Error(`${what} is one line of up to ${max} characters`);
  return value;
}

/** Words that may run over several lines. */
function text(value: unknown, max: number, what: string): string {
  if (
    typeof value !== "string" ||
    value.trim() !== value ||
    value === "" ||
    value.length > max ||
    hasControl(value.replaceAll("\n", ""))
  )
    throw new Error(`${what} is text of up to ${max} characters`);
  return value;
}

function address(value: unknown, what: string): string | undefined {
  if (value === undefined) return undefined;
  if (!isHttpsAddress(value)) throw new Error(`${what} is https`);
  return value as string;
}

function isHttpsAddress(value: unknown): boolean {
  if (typeof value !== "string" || hasControl(value)) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      parsed.username === "" &&
      parsed.password === ""
    );
  } catch {
    return false;
  }
}

function only(value: object, allowed: readonly string[], what: string): void {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${what} is an object`);
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw new Error(`Unknown ${what} field ${key}`);
}
