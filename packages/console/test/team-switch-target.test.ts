import { expect, test } from "vitest";
import { teamSwitchPath } from "../src/teams/team-switch-target";

test("teamSwitchPath preserves built-in sections and tabs across teams", () => {
  expect(teamSwitchPath("/teams/team-a/apps", "team-a", "team-b")).toBe(
    "/teams/team-b/apps",
  );
  expect(teamSwitchPath("/teams/team-a/agents", "team-a", "team-b")).toBe(
    "/teams/team-b/agents",
  );
  expect(
    teamSwitchPath("/teams/team-a/developers/apis", "team-a", "team-b"),
  ).toBe("/teams/team-b/developers/apis");
  expect(
    teamSwitchPath("/teams/team-a/developers/connect", "team-a", "team-b"),
  ).toBe("/teams/team-b/developers/connect");
  expect(
    teamSwitchPath("/teams/team-a/settings/members", "team-a", "team-b"),
  ).toBe("/teams/team-b/settings/members");
});

test("teamSwitchPath steps back from team-scoped call details to activity list", () => {
  expect(
    teamSwitchPath("/teams/team-a/activity/call_123", "team-a", "team-b"),
  ).toBe("/teams/team-b/activity");
});

test("teamSwitchPath preserves global data and built-in provider routes while stepping back from custom providers", () => {
  expect(
    teamSwitchPath(
      "/teams/team-a/data/subjects/google-search",
      "team-a",
      "team-b",
    ),
  ).toBe("/teams/team-b/data/subjects/google-search");
  expect(
    teamSwitchPath(
      "/teams/team-a/data/capabilities/web.search",
      "team-a",
      "team-b",
    ),
  ).toBe("/teams/team-b/data/capabilities/web.search");
  expect(
    teamSwitchPath("/teams/team-a/providers/github", "team-a", "team-b", {
      isCustomProvider: (name) => name === "acme-internal",
    }),
  ).toBe("/teams/team-b/providers/github");
  expect(
    teamSwitchPath(
      "/teams/team-a/providers/acme-internal",
      "team-a",
      "team-b",
      {
        isCustomProvider: (name) => name === "acme-internal",
      },
    ),
  ).toBe("/teams/team-b/developers/apis");
});

test("teamSwitchPath preserves host-registered extra team pages and falls back outside team routes", () => {
  expect(
    teamSwitchPath("/teams/team-a/billing", "team-a", "team-b", {
      extraPaths: ["/billing"],
    }),
  ).toBe("/teams/team-b/billing");
  expect(teamSwitchPath("/admin/users", "team-a", "team-b")).toBe(
    "/teams/team-b",
  );
  expect(teamSwitchPath("/teams/team-a", "team-a", "team-b")).toBe(
    "/teams/team-b",
  );
});
