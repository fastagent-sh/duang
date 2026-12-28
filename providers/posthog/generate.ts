// Writes the operations of providers/posthog from the OpenAPI document that PostHog publishes for
// its API.
//
//   bun providers/posthog/generate.ts && bunx biome check --write providers/posthog
//
// The document is PostHog Cloud's (`/api/schema/`): the same reading of it as a team's own import,
// so what is written, in generated/, is each operation as data, which `provider.ts` turns into
// operations. PostHog files each operation under a tag, which is the group here. It has some
// 2,700 operations; those kept are what a team measures and ships its product with: insights,
// dashboards, persons, cohorts, queries, events and properties, feature flags, experiments,
// surveys, session replay, error tracking, web analytics, alerts and subscriptions, and the
// organization's projects and members.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: personal and
//   project API keys, a project's tokens and secrets, public sharing (which makes an access token
//   and a password), the sources and destinations that hold other services' keys, SSO and SCIM;
// - what is not about a team's product data: PostHog's own AI products, billing, the data
//   warehouse and the messaging, CDP and workflow tooling.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "PostHog Cloud /api/schema/";
const URL = "https://us.posthog.com/api/schema/?format=json";

const PROJECT = "12345";
const ALERT = "0192d5e0-7a43-7c2b-9d1e-3b4a5c6d7e8f";
const THRESHOLD = {
  configuration: { type: "absolute", bounds: { lower: 100 } },
};
const SAVED_METRIC = {
  name: "Signup rate",
  query: {
    kind: "ExperimentMetric",
    metric_type: "mean",
    source: { kind: "EventsNode", event: "signed_up" },
  },
};
const SCHEDULED_CHANGE = {
  record_id: "123",
  model_name: "FeatureFlag",
  payload: { operation: "update_status", value: true },
  scheduled_at: "2026-12-01T09:00:00Z",
};
const WEB_EXPERIMENT = {
  name: "Homepage headline",
  variants: {
    control: { rollout_percentage: 50 },
    test: { rollout_percentage: 50, transforms: [] },
  },
};

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that is one of many shapes, a path parameter that is a number or a string.
 */
const EXAMPLES: Record<string, Record<string, unknown>> = {
  "query-create": {
    project_id: PROJECT,
    body: {
      query: {
        kind: "HogQLQuery",
        query:
          "select event, count() as n from events where timestamp > now() - interval 7 day group by event order by n desc limit 10",
      },
    },
  },
  "insights-retrieve": { project_id: PROJECT, id: "42" },
  "insights-destroy": { project_id: PROJECT, id: "42" },
  "insights-data-checks-retrieve": { project_id: PROJECT, id: "42" },
  "insights-update": {
    project_id: PROJECT,
    id: "42",
    body: { name: "Signups" },
  },
  "insights-partial-update": {
    project_id: PROJECT,
    id: "42",
    body: { name: "Signups" },
  },
  "alerts-create": {
    project_id: PROJECT,
    body: {
      name: "Pageviews drop",
      insight: 42,
      subscribed_users: [1],
      threshold: THRESHOLD,
      condition: { type: "absolute_value" },
    },
  },
  "alerts-update": {
    project_id: PROJECT,
    id: ALERT,
    body: {
      name: "Pageviews drop",
      insight: 42,
      subscribed_users: [1],
      threshold: THRESHOLD,
    },
  },
  "alerts-partial-update": {
    project_id: PROJECT,
    id: ALERT,
    body: { threshold: THRESHOLD },
  },
  "experiment-saved-metrics-create": {
    project_id: PROJECT,
    body: SAVED_METRIC,
  },
  "experiment-saved-metrics-update": {
    project_id: PROJECT,
    id: 7,
    body: SAVED_METRIC,
  },
  "experiment-saved-metrics-partial-update": {
    project_id: PROJECT,
    id: 7,
    body: { name: "Signup rate" },
  },
  "scheduled-changes-create": { project_id: PROJECT, body: SCHEDULED_CHANGE },
  "scheduled-changes-update": {
    project_id: PROJECT,
    id: 7,
    body: SCHEDULED_CHANGE,
  },
  "scheduled-changes-partial-update": {
    project_id: PROJECT,
    id: 7,
    body: { payload: { operation: "update_status", value: false } },
  },
  "web-experiments-create": { project_id: PROJECT, body: WEB_EXPERIMENT },
  "web-experiments-update": {
    project_id: PROJECT,
    id: 7,
    body: WEB_EXPERIMENT,
  },
  "web-experiments-partial-update": {
    project_id: PROJECT,
    id: 7,
    body: { name: "Homepage headline" },
  },
};

/** The tags of what a team measures and ships its product with. */
const KEPT = new Set([
  "actions",
  "alerts",
  "annotations",
  "announcements",
  "cohorts",
  "comments",
  "dashboard_templates",
  "dashboards",
  "early_access_feature",
  "error_tracking",
  "event_definitions",
  "events",
  "experiment_holdouts",
  "experiment_saved_metrics",
  "experiments",
  "exports",
  "feature_flags",
  "groups",
  "groups_types",
  "heatmaps",
  "insight_variables",
  "insights",
  "organizations",
  "persons",
  "product_tours",
  "property_definitions",
  "query",
  "replay",
  "scheduled_changes",
  "session_recordings",
  "sessions",
  "subscriptions",
  "surveys",
  "users",
  "web_analytics",
  "web_experiments",
  "web_vitals",
]);

/** What of the organization's own is kept: the organization, its members, invites, roles and projects. */
const ORGANIZATION_HERE =
  /^\/api\/organizations\/(\{[^}]+\}\/(members(\/\{[^}]+\})?|invites(\/(bulk|\{[^}]+\}))?|roles(\/\{[^}]+\})?|projects(\/\{[^}]+\}(\/(activity|experiments_config))?)?)?)?\/?$/;

/** The reason an operation is left out for what it takes or gives, or undefined. */
function refused(path: string): string | undefined {
  if (
    /personal_api_keys|secret_api_keys|scoped_api_keys|revoke_leaked_key/.test(
      path,
    )
  )
    return "It makes, lists or revokes API keys";
  if (/\/sharing(\/|$)/.test(path))
    return "Public sharing makes an access token and a password";
  if (
    /\/(reset_token|rotate_secret_token|delete_secret_token_backup|rotate_heatmaps_screenshot_secret|generate_conversations_public_token)\/$/.test(
      path,
    )
  )
    return "It makes or rotates a project's token or secret";
  if (/remote_config/.test(path))
    return "It gives the configuration an SDK is started with, which holds the project's token";
  return undefined;
}

const document = (await fetchJson(URL)) as Record<string, unknown>;

/** What a schema is, with the schemas it refers to, in characters. */
const sizes = new Map<string, number>();
function size(schema: unknown, open: Set<string>): number {
  if (typeof schema !== "object" || schema === null) return 0;
  const node = schema as Record<string, unknown>;
  if (typeof node.$ref === "string") {
    const known = sizes.get(node.$ref);
    if (known !== undefined) return known;
    if (open.has(node.$ref)) return 0;
    let target: unknown = document;
    for (const part of node.$ref.replace(/^#\//, "").split("/"))
      target = (target as Record<string, unknown> | undefined)?.[part];
    const inside = size(target, new Set([...open, node.$ref]));
    sizes.set(node.$ref, inside);
    return inside;
  }
  let total = 0;
  for (const [key, value] of Object.entries(node))
    total +=
      key.length +
      (Array.isArray(value)
        ? value.reduce((sum: number, part) => sum + size(part, open), 0)
        : typeof value === "object"
          ? size(value, open)
          : String(value).length);
  return total;
}

/**
 * A query node is one of some thirty kinds, each with its own fields, and an insight, an
 * experiment or an alert has one: written out in full that is hundreds of kilobytes in each
 * operation. Such a property is an object whose `kind` says which, and PostHog's documentation
 * says what the kind takes.
 */
const TOO_BIG = 20_000;
function shrink(schema: unknown, seen: Set<unknown>): void {
  if (typeof schema !== "object" || schema === null || seen.has(schema)) return;
  seen.add(schema);
  const node = schema as Record<string, unknown>;
  if (typeof node.$ref === "string") {
    let target: unknown = document;
    for (const part of node.$ref.replace(/^#\//, "").split("/"))
      target = (target as Record<string, unknown> | undefined)?.[part];
    shrink(target, seen);
    return;
  }
  const properties = node.properties as Record<string, unknown> | undefined;
  if (typeof properties === "object" && properties !== null)
    for (const [name, property] of Object.entries(properties)) {
      if (size(property, new Set()) > TOO_BIG) {
        const given = property as { description?: string; readOnly?: boolean };
        properties[name] = {
          type: ["object", "null"],
          ...(given.readOnly === true ? { readOnly: true } : {}),
          description: `${given.description === undefined ? "" : `${given.description} `}An object whose \`kind\` says which query it is (for example HogQLQuery, TrendsQuery or FunnelsQuery), with the fields PostHog documents for that kind.`,
        };
      } else shrink(property, seen);
    }
  for (const key of ["items", "allOf", "anyOf", "oneOf"]) {
    const value = node[key];
    for (const part of Array.isArray(value) ? value : [value])
      shrink(part, seen);
  }
}

const seen = new Set<unknown>();
for (const item of Object.values(
  (document.paths ?? {}) as Record<string, Record<string, unknown>>,
))
  for (const operation of Object.values(item)) {
    const body = (
      operation as {
        requestBody?: { content?: Record<string, { schema?: unknown }> };
      }
    ).requestBody?.content?.["application/json"]?.schema;
    shrink(body, seen);
  }

generate({
  provider: "posthog",
  source: SOURCE,
  examples: EXAMPLES,
  // POST operations that only read: queries, and what asks PostHog to compute something.
  read: (name) =>
    /^query-(create|upgrade-create|create-with-kind)$|-query$|-timeline-create$|^feature-flags-(test-evaluation|user-blast-radius)-create$/.test(
      name,
    ),
  document,
  // The operations of the organization itself are named for the verb alone in the document.
  rename: (found) =>
    found.tags[0] === "organizations" &&
    /^(list|create|retrieve|update|partial-update|destroy)$/.test(found.name)
      ? `organizations-${found.name}`
      : undefined,
  place: (found) => {
    const tag = found.tags[0] ?? "Other";
    if (found.deprecated) return { skip: "PostHog says it is on its way out" };
    if (!KEPT.has(tag))
      return { skip: "It is not about a team's product data" };
    if (tag === "organizations" && !ORGANIZATION_HERE.test(found.path))
      return {
        skip: "It is not about the organization's members and projects",
      };
    // A project's own answer holds its secret API token and the tokens of its live events and
    // heatmaps; the organization's answer lists its projects by id and name.
    if (
      tag === "organizations" &&
      found.method !== "DELETE" &&
      /\/projects(\/\{[^}]+\})?\/?$/.test(found.path)
    )
      return { skip: "Its answer holds the project's secret API token" };
    if (
      tag === "users" &&
      !(
        found.method === "GET" &&
        /^\/api\/users\/(\{[^}]+\}\/)?$/.test(found.path)
      )
    )
      return {
        skip: "It changes the sign-in, sessions or integrations of a person",
      };
    const reason = refused(found.path);
    if (reason !== undefined) return { skip: reason };
    const words = tag.replace(/_/g, " ");
    return `${words.charAt(0).toUpperCase()}${words.slice(1)}`.slice(0, 40);
  },
});
