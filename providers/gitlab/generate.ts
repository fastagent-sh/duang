// Writes the operations of providers/gitlab from the OpenAPI document that GitLab publishes for its
// REST API.
//
//   bun providers/gitlab/generate.ts && bunx biome check --write providers/gitlab
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (access tokens, deploy keys and tokens, CI variables' values, runners' tokens, hooks'
// tokens) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "gitlab",
  source: "GitLab openapi_v3",
  url: "https://docs.gitlab.com/api/openapi/openapi_v3.yaml",
  refuse: ({ path, tags }) => {
    if (/\/emails?(\/|$)/.test(path))
      return "It is about email addresses, which the discovery of people's emails is for";
    if (
      [
        "geo",
        "sidekiq",
        "storage-moves",
        "ldap",
        "usage-data",
        "provider-identities",
        "vscode",
      ].includes((tags[0] ?? "").toLowerCase())
    )
      return "It is for administering the server, not for a team's projects";
    return undefined;
  },
  // The document has no operation ids: the names are made from the method and the path.
  rename: ({ method, path }) => {
    const parts = path
      .replace(/^\/api\/v4/, "")
      .split("/")
      .filter((part) => part !== "");
    const verb =
      method === "GET"
        ? parts.at(-1)?.startsWith("{")
          ? "get"
          : "list"
        : method === "POST"
          ? "create"
          : method === "DELETE"
            ? "delete"
            : "update";
    const words = parts
      .filter((part) => !part.startsWith("{"))
      .map((part) => part.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase());
    const tail = parts.at(-1)?.startsWith("{") ? "" : "";
    return `${verb}-${words.join("-")}${tail}${method === "PUT" ? "-put" : ""}`
      .replace(/-+/g, "-")
      .replace(/-$/, "");
  },
});
