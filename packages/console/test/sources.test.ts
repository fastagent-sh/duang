import { describe, expect, it } from "vitest";
import { definitions as providerDefinitions } from "../../../providers/index";
import type {
  ConnectableProvider,
  Connection,
} from "../src/connections/connections-queries";
import { joinSources } from "../src/sources/arrange";
import { searchSources } from "../src/sources/catalog-search";
import { searchCatalog } from "../src/sources/data-catalog";
import {
  APP_SECTION_OF_PROVIDER,
  appSectionsOfProviders,
  appSectionTitle,
  dataRegionOfSubject,
  dataSectionsOfSubjects,
  dataSectionTitle,
  matchesAppRole,
  matchesDataRole,
} from "../src/sources/sections";
import { connectionAction } from "../src/sources/source-connection";
import type { Source } from "../src/sources/sources-queries";
import type { Subject } from "../src/sources/subjects";

it("shows the matching capability first without hiding a paused sibling or changing the subject count", () => {
  const company = {
    name: "companies.lookup",
    title: "Look up a company",
    summary: "",
    topics: ["gtm"],
    subject: "companies",
    state: "needs_attention",
    serving: [],
  } as const;
  const funding = {
    ...company,
    name: "companies.funding",
    title: "Funding rounds",
    state: "ready",
  } as const;
  const unrelated = {
    ...company,
    subject: "amazon",
    name: "amazon.products",
    title: "Products",
  } as const;
  expect(searchCatalog([company, funding, unrelated], "funding")).toMatchObject(
    [
      {
        id: "people-companies-jobs",
        items: [
          {
            subject: "companies",
            paused: true,
            capabilities: [funding, company],
          },
        ],
      },
    ],
  );
});

const data: Source = {
  name: "data-provider",
  title: "Example data",
  kind: "data",
  state: "not_connected",
  connection: { state: "none" },
  custom: false,
  topics: ["web", "seo"],
};
const app: Source = {
  ...data,
  name: "app-provider",
  title: "Example app",
  kind: "app",
};
const provider: ConnectableProvider = {
  name: data.name,
  title: data.title,
  kind: "api_key",
  fields: ["key"],
};
const appProvider: ConnectableProvider = {
  ...provider,
  name: app.name,
  title: app.title,
  kind: "oauth",
};
const account: Connection = {
  id: "data-account",
  name: "Data account",
  provider: data.name,
  state: { kind: "active" },
  is_default: true,
  kind: "api_key",
  account: null,
  scopes: null,
  expires_at: null,
  created_at: "2026-01-01T00:00:00Z",
  created_by: "member",
};
const stopped: Source = {
  ...data,
  state: "stopped",
  connection: {
    state: "needs_authorization",
    id: account.id,
    name: account.name,
  },
};

describe("the shared Apps and Data interaction", () => {
  it("finds an app by translated category without including data providers or unrelated apps", () => {
    const stripe = { ...app, name: "stripe", title: "Stripe" };
    const linear = { ...app, name: "linear", title: "Linear" };
    const paymentData = { ...data, title: "企业银行" };
    expect(
      searchSources("app", [stripe, paymentData, linear], "企业银行"),
    ).toMatchObject([{ id: "commerce-billing", items: [stripe] }]);
  });

  it("uses only the selected provider, even when another is connectable", () => {
    expect(connectionAction(data, [appProvider])).toBeUndefined();
    expect(connectionAction(data, [appProvider, provider])).toEqual({
      label: "Add your key",
      provider,
    });
  });

  it("repairs exactly the selected data connection rather than creating a replacement account", () => {
    expect(connectionAction(stopped, [provider])).toEqual({
      label: "Reconnect",
      provider,
      repairing: { id: account.id, name: account.name },
    });
    expect(
      connectionAction({ ...stopped, connection: { state: "none" } }, [
        provider,
      ]),
    ).toBeUndefined();
  });
});

// The catalog is a file of every provider there is, and the statuses are what the server says of
// the team's: an app the deployment has no OAuth app for is in the first and not in the second.
// Left with no state, it broke the page that sorts sources by state.
describe("the team's sources from the catalog and the statuses", () => {
  const { state: _state, connection: _connection, ...entry } = data;
  const status = {
    name: data.name,
    state: data.state,
    connection: data.connection,
  };
  const { state: _s, connection: _c, ...appEntry } = app;
  const own: Source = {
    ...data,
    name: "acme-api",
    title: "Acme",
    custom: true,
  };

  it("leaves out a source the statuses do not name", () => {
    expect(joinSources([entry, appEntry], [status])).toEqual([data]);
  });

  it("leaves out a source that is in the statuses only as how the team stands, since nothing says what it is", () => {
    expect(
      joinSources(
        [entry],
        [status, { ...status, name: "newer-than-the-file" }],
      ),
    ).toEqual([data]);
  });

  it("has a provider the team registered, which only the statuses know", () => {
    expect(joinSources([entry], [status, own]).map((one) => one.name)).toEqual([
      data.name,
      "acme-api",
    ]);
  });
});

describe("decoupled /data and /apps console sections", () => {
  it("groups /data subjects into external data domains instead of shared app topics", () => {
    const subjects: readonly {
      subject: Subject;
      topic: "web" | "ecommerce" | "social" | "code" | "papers";
    }[] = [
      { subject: "app-store", topic: "ecommerce" },
      { subject: "google-maps", topic: "web" },
      { subject: "creators", topic: "social" },
      { subject: "legal", topic: "papers" },
      { subject: "github", topic: "code" },
      { subject: "ai-search", topic: "web" },
    ];
    const grouped = dataSectionsOfSubjects(
      subjects,
      (item) => item.subject,
      (item) => item.topic,
    );
    const sectionBySubject = Object.fromEntries(
      grouped.flatMap((section) =>
        section.items.map((item) => [item.subject, section.id]),
      ),
    );
    expect(sectionBySubject).toEqual({
      "app-store": "apps-reviews",
      "google-maps": "apps-reviews",
      creators: "people-companies-jobs",
      legal: "public-records",
      github: "web-search",
      "ai-search": "seo-ads",
    });
  });

  it("groups /apps providers by team workflow rather than /data headings", () => {
    const apps = [
      { name: "mixpanel", topic: "analytics" as const },
      { name: "mercury", topic: "payments" as const },
      { name: "stripe", topic: "payments" as const },
      { name: "postiz", topic: "productivity" as const },
      { name: "intercom", topic: "support" as const },
      { name: "resend", topic: "messaging" as const },
      { name: "linear", topic: "productivity" as const },
      { name: "custom-internal-crm", topic: "gtm" as const },
    ];
    const grouped = appSectionsOfProviders(
      apps,
      (item) => item.name,
      (item) => item.topic,
    );
    const sectionByApp = Object.fromEntries(
      grouped.flatMap((section) =>
        section.items.map((item) => [item.name, section.id]),
      ),
    );
    expect(sectionByApp).toEqual({
      mixpanel: "analytics-seo",
      mercury: "commerce-billing",
      stripe: "commerce-billing",
      postiz: "social-ads",
      intercom: "crm-support",
      resend: "marketing-cms",
      linear: "projects",
      "custom-internal-crm": "crm-support",
    });
  });

  it("assigns an explicit /apps workflow section to every catalog team app", () => {
    const missing = providerDefinitions
      .filter((p) => p.meta?.kind === "app")
      .map((p) => p.name)
      .filter((name) => APP_SECTION_OF_PROVIDER[name] === undefined)
      .sort();
    expect(missing).toEqual([]);
  });

  it("provides localized section titles, region classification, and role filters", () => {
    expect(dataSectionTitle("seo-ads", "en")).toBe("SEO/GEO & Ads");
    expect(dataSectionTitle("seo-ads", "zh-cn")).toBe("SEO / GEO 与广告");
    expect(appSectionTitle("commerce-billing", "en")).toBe(
      "Commerce, Banking & Billing",
    );
    expect(appSectionTitle("commerce-billing", "zh-cn")).toBe(
      "收款、企业银行与财务",
    );
    expect(dataRegionOfSubject("xiaohongshu")).toBe("china");
    expect(dataRegionOfSubject("tiktok")).toBe("global");
    expect(matchesDataRole("companies", "gtm", "gtm")).toBe(true);
    expect(matchesDataRole("stocks", "stocks", "gtm")).toBe(false);
    expect(matchesAppRole("stripe", "payments", "commerce-research")).toBe(
      true,
    );
    expect(matchesAppRole("sentry", "monitoring", "commerce-research")).toBe(
      false,
    );
  });
});
