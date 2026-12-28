// Writes the operations of providers/github from the OpenAPI document that GitHub publishes for
// its REST API.
//
//   bun providers/github/generate.ts && bunx biome check --write providers/github
//
// The document is `github/rest-api-description` (api.github.com): the same reading of it as a team's
// own import, so what is written, in generated/, is each operation as data, which `provider.ts`
// turns into operations. GitHub files each operation under a category and a subcategory, which
// are the groups here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: setting a
//   secret's value, the public key a secret is sealed with, registration and removal tokens for
//   runners, installation access tokens, a webhook's secret, and the alerts of secret scanning,
//   whose answer is the secret that was found;
// - what is not about a team's repositories and organization: GitHub Apps' own endpoints (they
//   are called with an app's JWT, not a token), Codespaces, Copilot, Copilot Spaces, agents,
//   migrations, Classroom, OIDC, private registries, hosted compute, campaigns, and the
//   reference lists (emojis, gitignore templates, codes of conduct, Markdown).
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "github/rest-api-description api.github.com";
const URL =
  "https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json";

const REPO = { owner: "octo-org", repo: "octo-repo" };

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that has to carry one of several fields, a path parameter that is a number or a name.
 */
const EXAMPLES: Record<string, Record<string, unknown>> = {
  "code-scanning-update-ai-scan-enablement-for-org": {
    org: "octo-org",
    body: { pr_scan: "enabled" },
  },
  "code-scanning-update-ai-scan-enablement": {
    ...REPO,
    body: { pr_scan: "enabled" },
  },
  "projects-add-item-for-org": {
    org: "octo-org",
    project_number: 1,
    body: { type: "Issue", owner: "octo-org", repo: "octo-repo", number: 42 },
  },
  "projects-add-item-for-user": {
    username: "octocat",
    project_number: 1,
    body: { type: "Issue", owner: "octocat", repo: "hello-world", number: 42 },
  },
  "secret-scanning-update-org-custom-pattern": {
    org: "octo-org",
    pattern_id: 1,
    body: { custom_pattern_version: "1", pattern: "acme_[a-z0-9]{32}" },
  },
  "secret-scanning-update-repo-custom-pattern": {
    ...REPO,
    pattern_id: 1,
    body: { custom_pattern_version: "1", pattern: "acme_[a-z0-9]{32}" },
  },
  "actions-get-workflow": { ...REPO, workflow_id: "ci.yml" },
  "actions-disable-workflow": { ...REPO, workflow_id: "ci.yml" },
  "actions-enable-workflow": { ...REPO, workflow_id: "ci.yml" },
  "actions-list-workflow-runs": { ...REPO, workflow_id: "ci.yml" },
  "actions-get-workflow-usage": { ...REPO, workflow_id: "ci.yml" },
  "actions-create-workflow-dispatch": {
    ...REPO,
    workflow_id: "ci.yml",
    body: { ref: "main" },
  },
  "checks-create": {
    ...REPO,
    body: {
      name: "lint",
      head_sha: "ce587453ced02b1526dfb4cb910479d431683101",
    },
  },
  "checks-update": {
    ...REPO,
    check_run_id: 4,
    body: { status: "completed", conclusion: "success" },
  },
  "code-quality-update-setup": { ...REPO, body: { state: "configured" } },
  "code-scanning-update-alert": {
    ...REPO,
    alert_number: 42,
    body: { state: "dismissed", dismissed_reason: "false positive" },
  },
  "code-scanning-create-variant-analysis": {
    ...REPO,
    body: {
      language: "python",
      query_pack: "<base64-encoded-gzipped-query-pack>",
      repositories: ["octocat/hello-world"],
    },
  },
  "dependabot-update-alert": {
    ...REPO,
    alert_number: 42,
    body: { state: "dismissed", dismissed_reason: "tolerable_risk" },
  },
  "issues-update-issue-artifact": {
    ...REPO,
    issue_number: 1,
    artifact_number: 1,
    body: { name: "notes" },
  },
  "repos-create-pages-site": {
    ...REPO,
    body: { build_type: "workflow" },
  },
  "repos-update-information-about-pages-site": {
    ...REPO,
    body: { build_type: "workflow" },
  },
  "repos-get-pages-deployment": { ...REPO, pages_deployment_id: "4f1d9f4e" },
  "repos-cancel-pages-deployment": {
    ...REPO,
    pages_deployment_id: "4f1d9f4e",
  },
  "secret-scanning-update-alert": {
    ...REPO,
    alert_number: 42,
    body: { state: "resolved", resolution: "false_positive" },
  },
  "pull-request-stacks-create": {
    ...REPO,
    body: { pull_requests: [1, 2] },
  },
};

const REDIRECT = "redirect";

const NOT_HERE = new Set([
  "agent-automations",
  "agent-merge",
  "agent-tasks",
  "agents",
  "apps",
  "campaigns",
  "classroom",
  "codes-of-conduct",
  "codespaces",
  "copilot",
  "copilot-spaces",
  "credentials",
  "emojis",
  "gitignore",
  "hosted-compute",
  "markdown",
  "migrations",
  "oidc",
  "private-registries",
]);

/** Subcategories that are the same word in several categories are named after their category. */
const TITLES: Record<string, string> = {
  actions: "Actions",
  activity: "Activity",
  billing: "Billing",
  checks: "Checks",
  "code-quality": "Code quality",
  "code-scanning": "Code scanning",
  "code-security": "Code security",
  dependabot: "Dependabot",
  "dependency-graph": "Dependency graph",
  gists: "Gists",
  git: "Git data",
  interactions: "Interaction limits",
  issues: "Issues",
  licenses: "Licenses",
  meta: "Meta",
  orgs: "Organizations",
  packages: "Packages",
  projects: "Projects",
  pulls: "Pull requests",
  reactions: "Reactions",
  repos: "Repositories",
  search: "Search",
  "secret-scanning": "Secret scanning",
  "security-advisories": "Security advisories",
  teams: "Teams",
  users: "Users",
};

/** The reason an operation is left out, or undefined. */
function refused(method: string, path: string): string | undefined {
  if (/\/secrets\/public-key$/.test(path))
    return "It gives the key a secret's value is sealed with";
  if (method === "PUT" && /\/secrets\/\{secret_name\}$/.test(path))
    return "It sets a secret's value";
  if (
    /\/runners\/(registration-token|remove-token|generate-jitconfig)$/.test(
      path,
    )
  )
    return "It makes a credential for a runner";
  if (/\/access_tokens$/.test(path)) return "It makes an access token";
  // Creating or changing a webhook sends its secret in the request. Reading, pinging, redelivering
  // and deleting one carry none.
  if (
    /\/hooks(\/\{hook_id\})?(\/config)?$/.test(path) &&
    /^(POST|PATCH)$/.test(method)
  )
    return "It takes a webhook's secret";
  return undefined;
}

generate({
  provider: "github",
  source: SOURCE,
  examples: EXAMPLES,
  document: await fetchJson(URL),
  // Reads GitHub's own filing of each operation into its tags, which `place` then reads.
  prepare: (operation) => {
    const filed = operation["x-github"] as
      | { category?: string; subcategory?: string }
      | undefined;
    if (filed?.category !== undefined)
      operation.tags = [filed.category, filed.subcategory ?? filed.category];
    // A download is answered with a redirect to the file, and a call does not follow a redirect.
    const codes = Object.keys((operation.responses ?? {}) as object);
    if (codes.includes("302") && !codes.some((code) => code.startsWith("2")))
      operation.tags = [REDIRECT];
  },
  place: (found) => {
    const [category = "", subcategory = ""] = found.tags;
    if (category === REDIRECT)
      return {
        skip: "It is answered with a redirect to a file, which a call does not follow",
      };
    if (NOT_HERE.has(category))
      return { skip: "It is not about a team's repositories and organization" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    if (
      category === "secret-scanning" &&
      subcategory === "secret-scanning" &&
      found.method === "GET" &&
      /\/alerts(\/\{alert_number\})?$/.test(found.path)
    )
      return { skip: "Its answer is the secret that was found" };
    // What it has left of its rate limit is not about a team's repositories, and "rate" and "limit"
    // are words that searches for rates and limits of other things find it by.
    if (category === "rate-limit")
      return { skip: "It is the token's own rate limit" };
    // Email addresses of the token's owner are its own account, and the words of a search for a
    // person's email would find them before the capability that does that.
    if (category === "users" && subcategory === "emails")
      return { skip: "It manages the email addresses of the token's owner" };
    const title = TITLES[category] ?? category;
    if (subcategory === category) return title;
    const sub = subcategory.replace(/-/g, " ");
    return `${title}: ${sub.charAt(0).toUpperCase()}${sub.slice(1)}`.slice(
      0,
      40,
    );
  },
});
