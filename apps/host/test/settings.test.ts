import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { ConfigurationError, hostSettings } from "../src/settings";
import { hostEnv } from "./support";

const valid = hostEnv("postgres://localhost/duang", "/var/lib/duang");
const REQUIRED = [
  "DATABASE_URL",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "CREDENTIAL_KEYS",
  "CURSOR_KEY",
];

function refusal(env: Record<string, string | undefined>): string {
  try {
    hostSettings(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigurationError);
    return (error as Error).message;
  }
  throw new Error("The settings were accepted");
}

test("a value that cannot be one is refused without echoing it", () => {
  const cases: Record<string, string> = {
    BETTER_AUTH_URL: "http://duang.example.com",
    APP_ORIGIN: "https://console.example.com/app",
    BETTER_AUTH_SECRET: "short-secret-value",
    CURSOR_KEY: btoa("too short"),
    ADMIN_PASSWORD: "short",
    PORT: "65536",
    TRUSTED_PROXIES: "10.0.0.0/33",
    WEB_ORIGIN: "http://web:3001/path",
  };
  for (const [name, value] of Object.entries(cases)) {
    const message = refusal({ ...valid, [name]: value });
    expect(message, name).toContain(name);
    expect(message, name).not.toContain(value);
  }
});

test(".env.example lists exactly the settings the host reads", async () => {
  const example = await readFile(
    new URL("../.env.example", import.meta.url),
    "utf8",
  );
  const listed = [...example.matchAll(/^([A-Z_]+)=/gm)].map(([, name]) => name);
  expect(listed.sort()).toEqual(
    [
      ...REQUIRED,
      "APP_ORIGIN",
      "ADMIN_EMAIL",
      "ADMIN_PASSWORD",
      "PORT",
      "DATA_DIR",
      "TRUSTED_PROXIES",
      "WEB_ORIGIN",
      "GITHUB_CLIENT_ID",
      "GITHUB_CLIENT_SECRET",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "OAUTH_GOOGLE_CLIENT_ID",
      "OAUTH_GOOGLE_CLIENT_SECRET",
    ].sort(),
  );
});

test("a field an app is given is held with it, and one for an app that is not registered is refused", () => {
  const registered = {
    ...valid,
    OAUTH_GOOGLE_CLIENT_ID: "client-id",
    OAUTH_GOOGLE_CLIENT_SECRET: "client-secret",
    OAUTH_GOOGLE_FIELD_DEVELOPER_TOKEN: "token-1234",
  };
  const app = hostSettings(registered).oauthApps.google;
  expect(Object.keys(app?.fields ?? {})).toEqual(["developer_token"]);
  const {
    OAUTH_GOOGLE_CLIENT_ID: _,
    OAUTH_GOOGLE_CLIENT_SECRET: __,
    ...bare
  } = registered;
  const message = refusal(bare);
  expect(message).toContain("OAUTH_GOOGLE_FIELD_DEVELOPER_TOKEN");
  expect(message).not.toContain("token-1234");
});
