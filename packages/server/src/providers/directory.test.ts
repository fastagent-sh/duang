import { compileProvider } from "@duang-ai/engine/compile";
import { at } from "@duang-ai/engine/definition";
import { expect, test } from "vitest";
import { connectableProviders, type ProviderDirectory } from "./directory";

const teamOAuthProvider = compileProvider({
  name: "zoho-like",
  hosts: ["https://mail.zoho.example"],
  auth: {
    oauth: {
      app: "zoho",
      authorizeUrl: "https://accounts.zoho.example/oauth/v2/auth",
      tokenUrl: "https://accounts.zoho.example/oauth/v2/token",
      scopes: ["openid", "email"],
      clientOwnership: "team",
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [],
});

const dualApiKeyProvider = compileProvider({
  name: "linear-like",
  hosts: ["https://api.linear.example"],
  auth: {
    oauth: {
      app: "linear",
      authorizeUrl: "https://linear.example/oauth/authorize",
      tokenUrl: "https://api.linear.example/oauth/token",
      scopeSeparator: ",",
      scopes: ["read", "write"],
      allowApiKey: true,
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
      account: {
        url: "https://api.linear.example/graphql",
        method: "POST",
        body: { query: "{ viewer { id email } }" },
        subject: (account) => at(account, "data", "viewer", "id"),
        label: (account) => at(account, "data", "viewer", "email"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "{key}" }],
  },
  operations: [],
});

const directory: ProviderDirectory = {
  async find(_teamId, name) {
    if (name === "zoho-like")
      return { provider: teamOAuthProvider, source: "catalog" };
    if (name === "linear-like")
      return { provider: dualApiKeyProvider, source: "catalog" };
    return undefined;
  },
  async list() {
    return [
      { provider: teamOAuthProvider, source: "catalog" },
      { provider: dualApiKeyProvider, source: "catalog" },
    ];
  },
};

test("connectableProviders treats a team-owned OAuth provider as deployment-owned when a deployment app is configured", async () => {
  const withoutDeployment = await connectableProviders(directory).find(
    "team-1",
    "zoho-like",
  );
  expect(withoutDeployment?.oauthApp).toEqual({
    app: "zoho",
    ownership: "team",
  });

  const withDeployment = await connectableProviders(
    directory,
    (oauth) => oauth.app === "zoho",
  ).find("team-1", "zoho-like");
  expect(withDeployment?.oauthApp).toEqual({
    app: "zoho",
    ownership: "deployment",
  });
});

test("connectableProviders falls back to api_key for allowApiKey OAuth providers when no deployment app is configured", async () => {
  const withoutApp = await connectableProviders(directory, () => false).find(
    "team-1",
    "linear-like",
  );
  expect(withoutApp?.kind).toBe("api_key");
  expect(withoutApp?.supportsOAuth).toBe(false);
  expect(withoutApp?.supportsApiKey).toBe(true);
  expect(withoutApp?.oauthApp).toBeUndefined();

  const withApp = await connectableProviders(
    directory,
    (oauth) => oauth.app === "linear",
  ).find("team-1", "linear-like");
  expect(withApp?.kind).toBe("oauth");
  expect(withApp?.supportsOAuth).toBe(true);
  expect(withApp?.supportsApiKey).toBe(true);
  expect(withApp?.oauthApp).toEqual({
    app: "linear",
    ownership: "deployment",
  });
});
