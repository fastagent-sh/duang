import { applePodcasts } from "@duang-ai/providers/apple-podcasts";
import { ashby } from "@duang-ai/providers/ashby";
import { bounceban } from "@duang-ai/providers/bounceban";
import { channel3 } from "@duang-ai/providers/channel3";
import { clinicaltrials } from "@duang-ai/providers/clinicaltrials";
import { cloro } from "@duang-ai/providers/cloro";
import { cloudflareDns } from "@duang-ai/providers/cloudflare-dns";
import { courtlistener } from "@duang-ai/providers/courtlistener";
import { cratesIo } from "@duang-ai/providers/crates-io";
import { crossref } from "@duang-ai/providers/crossref";
import { cveOrg } from "@duang-ai/providers/cve-org";
import { dataforseo } from "@duang-ai/providers/dataforseo";
import { ecfr } from "@duang-ai/providers/ecfr";
import { europepmc } from "@duang-ai/providers/europepmc";
import { federalRegister } from "@duang-ai/providers/federal-register";
import { frankfurter } from "@duang-ai/providers/frankfurter";
import { fred } from "@duang-ai/providers/fred";
import { fullenrich } from "@duang-ai/providers/fullenrich";
import { gleif } from "@duang-ai/providers/gleif";
import { greenhouse } from "@duang-ai/providers/greenhouse";
import { hackerNews } from "@duang-ai/providers/hacker-news";
import { huggingface } from "@duang-ai/providers/huggingface";
import { kalshi } from "@duang-ai/providers/kalshi";
import { lever } from "@duang-ai/providers/lever";
import { npmRegistry } from "@duang-ai/providers/npm-registry";
import { openMeteo } from "@duang-ai/providers/open-meteo";
import { openfda } from "@duang-ai/providers/openfda";
import { openrouter } from "@duang-ai/providers/openrouter";
import { opensanctions } from "@duang-ai/providers/opensanctions";
import { osv } from "@duang-ai/providers/osv";
import { prospeo } from "@duang-ai/providers/prospeo";
import { pypi } from "@duang-ai/providers/pypi";
import { rdap } from "@duang-ai/providers/rdap";
import { secEdgar } from "@duang-ai/providers/sec-edgar";
import { serpapi } from "@duang-ai/providers/serpapi";
import { theirstack } from "@duang-ai/providers/theirstack";
import { tranco } from "@duang-ai/providers/tranco";
import { usaspending } from "@duang-ai/providers/usaspending";
import { vaquill } from "@duang-ai/providers/vaquill";
import { wikipedia } from "@duang-ai/providers/wikipedia";
import { workable } from "@duang-ai/providers/workable";
import { worldBank } from "@duang-ai/providers/world-bank";
import { yahooFinance } from "@duang-ai/providers/yahoo-finance";
import { expect, test } from "vitest";
import {
  asked,
  capabilityProblemsOf,
  given,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(
  applePodcasts,
  ashby,
  bounceban,
  channel3,
  clinicaltrials,
  cloro,
  cloudflareDns,
  courtlistener,
  cratesIo,
  crossref,
  cveOrg,
  dataforseo,
  ecfr,
  europepmc,
  federalRegister,
  frankfurter,
  fred,
  fullenrich,
  gleif,
  greenhouse,
  hackerNews,
  huggingface,
  kalshi,
  lever,
  npmRegistry,
  openMeteo,
  openfda,
  openrouter,
  opensanctions,
  osv,
  prospeo,
  pypi,
  rdap,
  secEdgar,
  serpapi,
  theirstack,
  tranco,
  usaspending,
  vaquill,
  wikipedia,
  workable,
  worldBank,
  yahooFinance,
);

// What the B2B, e-commerce, GEO, legal, economy, stock, and public infrastructure capabilities give
// from recorded provider fixtures.

test("jobs.search returns postings from TheirStack and SerpApi Google Jobs", () => {
  const ts = given(
    "jobs.search",
    "theirstack",
    { query: "Senior Frontend Engineer", location: "US", limit: 3 },
    recorded("theirstack", "search-jobs").answer,
  );
  expect(ts.kind).toBe("succeeded");
  expect(ts.outputProblems).toEqual([]);
  expect(
    (ts.output as { jobs: { title: string; company?: string }[] }).jobs[0],
  ).toMatchObject({
    title: "Sample text 13319",
    company: "Chekhub",
  });

  const sp = given(
    "jobs.search",
    "serpapi",
    { query: "coffee", limit: 3 },
    recorded("serpapi", "jobs-search").answer,
  );
  expect(sp.kind).toBe("succeeded");
  expect(sp.outputProblems).toEqual([]);
  expect(
    (sp.output as { jobs: { title: string; company?: string }[] }).jobs[0],
  ).toMatchObject({
    title: "Sample text 11150",
    company: "Scooter's Coffee",
  });
});

test("companies.technographics, products.get, ai.search.monitor, and legal.statutes.search satisfy contracts", () => {
  const tech = given(
    "companies.technographics",
    "theirstack",
    { domain: "stripe.com", limit: 5 },
    recorded("theirstack", "technographics").answer,
  );
  expect(tech.kind).toBe("succeeded");
  expect(tech.outputProblems).toEqual([]);
  expect(
    (tech.output as { technologies: { name: string; confidence?: string }[] })
      .technologies[0],
  ).toMatchObject({ name: "Sample text 13346", confidence: "Sample text 896" });

  const prod = given(
    "products.get",
    "channel3",
    { url: "https://buy.trychannel3.com/0f17cd44-4168-5600-8fbd-0b7f4b3ee577" },
    recorded("channel3", "lookup-product").answer,
  );
  expect(prod.kind).toBe("succeeded");
  expect(prod.outputProblems).toEqual([]);
  expect(prod.output).toMatchObject({
    id: "Vz7JM7m",
    brand: "Mountain Warehouse",
    price: 29.99,
    currency: "USD",
  });

  const ai = given(
    "ai.search.monitor",
    "cloro",
    { prompt: "best CRM for startups", country: "US" },
    recorded("cloro", "monitor-chatgpt").answer,
  );
  expect(ai.kind).toBe("succeeded");
  expect(ai.outputProblems).toEqual([]);
  expect((ai.output as { text: string; sources: unknown[] }).text).toContain(
    "Sample text 750",
  );
  expect((ai.output as { sources: unknown[] }).sources.length).toBeGreaterThan(
    0,
  );

  const law = given(
    "legal.statutes.search",
    "vaquill",
    { query: "civil action for deprivation of rights", limit: 3 },
    recorded("vaquill", "search-statutes").answer,
  );
  expect(law.kind).toBe("succeeded");
  expect(law.outputProblems).toEqual([]);
  expect(
    (law.output as { statutes: { citation: string }[] }).statutes[0]?.citation,
  ).toContain("Sample text 16172");
});

test("stocks.quote, stocks.filings.search, economy.series.*, domain.*, and hackernews.stories.search satisfy contracts", () => {
  const quote = given(
    "stocks.quote",
    "yahoo-finance",
    { symbol: "AAPL" },
    recorded("yahoo-finance", "spark").answer,
  );
  expect(quote.kind).toBe("succeeded");
  expect(quote.outputProblems).toEqual([]);
  expect(quote.output).toMatchObject({ symbol: "AAPL", price: 356.06 });

  const filings = given(
    "stocks.filings.search",
    "sec-edgar",
    { query: '"supply chain"', forms: "10-K" },
    recorded("sec-edgar", "search-filings").answer,
  );
  expect(filings.kind).toBe("succeeded");
  expect(filings.outputProblems).toEqual([]);
  expect(
    (filings.output as { filings: { form: string; cik?: string }[] })
      .filings[0],
  ).toMatchObject({ form: "Sample text 10406", cik: "0000320193" });

  const defaultDns = { domain: "example.com" };
  expect(
    asked("domain.dns.lookup", "cloudflare-dns", defaultDns).query,
  ).toEqual({ name: defaultDns.domain });
  const dns = given(
    "domain.dns.lookup",
    "cloudflare-dns",
    defaultDns,
    recorded("cloudflare-dns", "resolve").answer,
  );
  expect(dns.kind).toBe("succeeded");
  expect(dns.outputProblems).toEqual([]);
  // A record's type is given by the name it is asked with, not DNS's number for it.
  expect((dns.output as { records: { type: string }[] }).records[0]?.type).toBe(
    "A",
  );

  const whois = given(
    "domain.whois.lookup",
    "rdap",
    { domain: "example.com" },
    recorded("rdap", "domain-com").answer,
  );
  expect(whois.kind).toBe("succeeded");
  expect(whois.outputProblems).toEqual([]);
  expect(whois.output).toMatchObject({
    domain: "sample text 7957",
    registered_at: "1995-08-14T04:00:00Z",
    expires_at: "2027-08-13T04:00:00Z",
  });
  // A domain is asked of the registry that holds its top-level domain.
  const org = given(
    "domain.whois.lookup",
    "rdap",
    { domain: "wikipedia.org" },
    recorded("rdap", "domain-org").answer,
  );
  expect(org.kind).toBe("succeeded");
  expect(org.output).toMatchObject({ domain: "sample text 8055" });
  expect(
    providerProblemsOf("domain.whois.lookup", "rdap", {
      domain: "example.de",
    }),
  ).not.toEqual([]);

  const fredSearch = given(
    "economy.series.search",
    "fred",
    { query: "consumer price index", limit: 5 },
    recorded("fred", "search-series").answer,
  );
  expect(fredSearch.kind).toBe("succeeded");
  expect(fredSearch.outputProblems).toEqual([]);
  expect(
    (fredSearch.output as { series: { id: string }[] }).series[0]?.id,
  ).toBe("CPIAUCSL");

  const fredObs = given(
    "economy.series.observations",
    "fred",
    { series_id: "UNRATE", limit: 12 },
    recorded("fred", "observations").answer,
  );
  expect(fredObs.kind).toBe("succeeded");
  expect(fredObs.outputProblems).toEqual([]);
  expect(
    (fredObs.output as { observations: { date: string; value: number }[] })
      .observations[0],
  ).toEqual({ date: "2026-10-01", value: 4.1 });

  const hn = given(
    "hackernews.stories.search",
    "hacker-news",
    { query: "duckdb", limit: 3 },
    recorded("hacker-news", "search").answer,
  );
  expect(hn.kind).toBe("succeeded");
  expect(hn.outputProblems).toEqual([]);
  expect(
    (hn.output as { stories: { id: string; title: string; points?: number }[] })
      .stories[0],
  ).toMatchObject({
    id: "90002153",
    title: "Sample text 2154",
    points: 926,
  });

  const current = given(
    "weather.current",
    "open-meteo",
    { latitude: 52.52, longitude: 13.41 },
    recorded("open-meteo", "forecast").answer,
  );
  expect(current.kind).toBe("succeeded");
  expect(current.outputProblems).toEqual([]);
  expect(current.output).toMatchObject({
    temperature_c: 3.6,
    wind_speed_kmh: 11.8,
    observed_at: "2026-11-11T11:15",
  });

  const history = given(
    "weather.history",
    "open-meteo",
    {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2024-01-01",
      end_date: "2024-01-03",
    },
    recorded("open-meteo", "history").answer,
  );
  expect(history.kind).toBe("succeeded");
  expect(history.outputProblems).toEqual([]);
  expect(history.output).toEqual({
    days: [
      { date: "2024-01-01", temperature_max_c: 7.5, precipitation_mm: 1.9 },
      { date: "2024-01-02", temperature_max_c: 8.1, precipitation_mm: 10.2 },
      { date: "2024-01-03", temperature_max_c: 10.6, precipitation_mm: 9.3 },
    ],
  });

  const emptyHistory = given(
    "weather.history",
    "open-meteo",
    {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2026-11-11",
      end_date: "2026-11-12",
    },
    {
      status: 200,
      headers: { "content-type": "application/json" },
      body: {
        latitude: 52.52,
        longitude: 13.41,
        daily: {
          time: ["2026-11-11", "2026-11-12"],
          temperature_2m_max: [null, null],
          temperature_2m_min: [null, null],
          precipitation_sum: [null, null],
        },
      },
    },
  );
  expect(emptyHistory.kind).toBe("no_result");
});

test("stocks.financials.get, companies.registry.search, and dual-ATS jobs.company.list satisfy contracts", () => {
  const fin = given(
    "stocks.financials.get",
    "sec-edgar",
    { cik: "320193" },
    recorded("sec-edgar", "company-facts").answer,
  );
  expect(fin.kind).toBe("succeeded");
  expect(fin.outputProblems).toEqual([]);
  expect(fin.output).toMatchObject({
    cik: "0000320193",
    entity_name: "Sample text 10401",
  });
  expect(
    (fin.output as { facts: { tag: string; value: number }[] }).facts.length,
  ).toBeGreaterThan(0);

  const reg = given(
    "companies.registry.search",
    "gleif",
    { query: "Stripe", limit: 3 },
    recorded("gleif", "search-lei").answer,
  );
  expect(reg.kind).toBe("succeeded");
  expect(reg.outputProblems).toEqual([]);
  expect(
    (reg.output as { entities: { lei: string; legal_name: string }[] })
      .entities[0],
  ).toMatchObject({
    lei: "894500XJAOZKM5ACG947",
    legal_name: "Sample text 2071",
  });

  const gh = given(
    "jobs.company.list",
    "greenhouse",
    { company: "anthropic" },
    recorded("greenhouse", "list-jobs").answer,
  );
  expect(gh.kind).toBe("succeeded");
  expect(gh.outputProblems).toEqual([]);
  expect(gh.output).toMatchObject({
    company: "anthropic",
    ats: "greenhouse",
  });
  expect(
    (gh.output as { jobs: { title: string }[] }).jobs.length,
  ).toBeGreaterThan(0);

  // A 404 on Greenhouse ends with no_result so multi-provider fallback reaches Lever.
  const ghMiss = given(
    "jobs.company.list",
    "greenhouse",
    { company: "palantir" },
    {
      status: 404,
      headers: { "content-type": "application/json" },
      body: { error: "Not found" },
    },
  );
  expect(ghMiss.kind).toBe("no_result");

  const lv = given(
    "jobs.company.list",
    "lever",
    { company: "palantir" },
    recorded("lever", "list-postings").answer,
  );
  expect(lv.kind).toBe("succeeded");
  expect(lv.outputProblems).toEqual([]);
  expect(lv.output).toMatchObject({
    company: "palantir",
    ats: "lever",
  });
  expect(
    (lv.output as { jobs: { title: string }[] }).jobs.length,
  ).toBeGreaterThan(0);
});

test("packages.get and security.vulnerabilities.* satisfy contracts across registries and CVE/OSV", () => {
  const npm = given(
    "packages.get",
    "npm-registry",
    { ecosystem: "npm", name: "hono" },
    recorded("npm-registry", "get-package").answer,
  );
  expect(npm.kind).toBe("succeeded");
  expect(npm.outputProblems).toEqual([]);
  expect(npm.output).toMatchObject({
    ecosystem: "npm",
    name: "Sample text 6082",
  });

  // Non-matching ecosystem declines cleanly so the right registry handles it.
  expect(
    providerProblemsOf("packages.get", "npm-registry", {
      ecosystem: "pypi",
      name: "httpx",
    }),
  ).toHaveLength(1);

  const py = given(
    "packages.get",
    "pypi",
    { ecosystem: "pypi", name: "httpx" },
    recorded("pypi", "get-package").answer,
  );
  expect(py.kind).toBe("succeeded");
  expect(py.outputProblems).toEqual([]);
  expect(py.output).toMatchObject({
    ecosystem: "pypi",
    name: "Sample text 7509",
  });

  const rs = given(
    "packages.get",
    "crates-io",
    { ecosystem: "cargo", name: "serde" },
    recorded("crates-io", "get-crate").answer,
  );
  expect(rs.kind).toBe("succeeded");
  expect(rs.outputProblems).toEqual([]);
  expect(rs.output).toMatchObject({
    ecosystem: "cargo",
    name: "Sample text 979",
  });

  const osvSearch = given(
    "security.vulnerabilities.search",
    "osv",
    { ecosystem: "npm", package: "lodash", version: "4.17.20" },
    recorded("osv", "query-vulns").answer,
  );
  expect(osvSearch.kind).toBe("succeeded");
  expect(osvSearch.outputProblems).toEqual([]);
  expect(
    (osvSearch.output as { vulnerabilities: { id: string }[] }).vulnerabilities
      .length,
  ).toBeGreaterThan(0);

  const cve = given(
    "security.vulnerability.get",
    "cve-org",
    { id: "CVE-2021-44228" },
    recorded("cve-org", "get-cve").answer,
  );
  expect(cve.kind).toBe("succeeded");
  expect(cve.outputProblems).toEqual([]);
  expect(cve.output).toMatchObject({ id: "CVE-2021-44228" });

  // CVE.org declines GHSA IDs so OSV.dev handles them seamlessly.
  expect(
    providerProblemsOf("security.vulnerability.get", "cve-org", {
      id: "GHSA-35jh-r3h4-6jhm",
    }),
  ).toHaveLength(1);

  const ghsa = given(
    "security.vulnerability.get",
    "osv",
    { id: "GHSA-35jh-r3h4-6jhm" },
    recorded("osv", "get-vuln").answer,
  );
  expect(ghsa.kind).toBe("succeeded");
  expect(ghsa.outputProblems).toEqual([]);
  expect(ghsa.output).toMatchObject({ id: "GHSA-35jh-r3h4-6jhm" });
});

test("patents.search, government.contracts.search, and Federal Register + eCFR legal.statutes.search satisfy contracts", () => {
  const patents = given(
    "patents.search",
    "serpapi",
    { query: "coffee" },
    recorded("serpapi", "google-patents").answer,
  );
  expect(patents.kind).toBe("succeeded");
  expect(patents.outputProblems).toEqual([]);
  expect(
    (patents.output as { patents: { title: string }[] }).patents.length,
  ).toBeGreaterThan(0);

  const awards = given(
    "government.contracts.search",
    "usaspending",
    { query: "artificial intelligence", limit: 3 },
    recorded("usaspending", "search-awards").answer,
  );
  expect(awards.kind).toBe("succeeded");
  expect(awards.outputProblems).toEqual([]);
  expect(
    (awards.output as { contracts: { award_id: string; recipient: string }[] })
      .contracts.length,
  ).toBeGreaterThan(0);

  for (const [provider, fixture] of [
    ["federal-register", "search-documents"],
    ["ecfr", "search-regulations"],
  ] as const) {
    const reg = given(
      "legal.statutes.search",
      provider,
      { query: "sanctions", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(reg.kind, provider).toBe("succeeded");
    expect(reg.outputProblems, provider).toEqual([]);
    expect(
      (reg.output as { statutes: { citation: string; title: string }[] })
        .statutes.length,
      provider,
    ).toBeGreaterThan(0);
  }
});

test("ai.models.search, clinical.trials.search, drugs.search, podcasts.search, and seo.domain.rank satisfy contracts", () => {
  const hf = given(
    "ai.models.search",
    "huggingface",
    { query: "qwen", limit: 3 },
    recorded("huggingface", "search-models").answer,
  );
  expect(hf.kind).toBe("succeeded");
  expect(hf.outputProblems).toEqual([]);
  expect(
    (hf.output as { models: { id: string }[] }).models.length,
  ).toBeGreaterThan(0);

  const or = given(
    "ai.models.search",
    "openrouter",
    { query: "qwen", limit: 3 },
    recorded("openrouter", "list-models").answer,
  );
  expect(or.kind).toBe("succeeded");
  expect(or.outputProblems).toEqual([]);
  expect(
    (or.output as { models: { id: string }[] }).models.length,
  ).toBeGreaterThan(0);

  const trials = given(
    "clinical.trials.search",
    "clinicaltrials",
    { query: "ozempic", limit: 3 },
    recorded("clinicaltrials", "search-studies").answer,
  );
  expect(trials.kind).toBe("succeeded");
  expect(trials.outputProblems).toEqual([]);
  expect(
    (trials.output as { trials: { id: string; title: string }[] }).trials
      .length,
  ).toBeGreaterThan(0);

  const drugs = given(
    "drugs.search",
    "openfda",
    { query: "advil", limit: 3 },
    recorded("openfda", "search-drug-labels").answer,
  );
  expect(drugs.kind).toBe("succeeded");
  expect(drugs.outputProblems).toEqual([]);
  expect(
    (drugs.output as { drugs: { brand_name: string }[] }).drugs.length,
  ).toBeGreaterThan(0);

  const podcasts = given(
    "podcasts.search",
    "apple-podcasts",
    { query: "ai", limit: 3 },
    recorded("apple-podcasts", "search-podcasts").answer,
  );
  expect(podcasts.kind).toBe("succeeded");
  expect(podcasts.outputProblems).toEqual([]);
  expect(
    (podcasts.output as { podcasts: { title: string }[] }).podcasts.length,
  ).toBeGreaterThan(0);

  // Apple serves JSON with `text/javascript; charset=utf-8`, so the runtime delivers a JSON string.
  const rawPodcastsAnswer = recorded(
    "apple-podcasts",
    "search-podcasts",
  ).answer;
  const podcastsTextJs = given(
    "podcasts.search",
    "apple-podcasts",
    { query: "ai", limit: 3 },
    {
      status: rawPodcastsAnswer.status,
      headers: { "content-type": "text/javascript; charset=utf-8" },
      body: JSON.stringify(rawPodcastsAnswer.body),
    },
  );
  expect(podcastsTextJs.kind).toBe("succeeded");
  expect(podcastsTextJs.outputProblems).toEqual([]);
  expect(
    (podcastsTextJs.output as { podcasts: { title: string }[] }).podcasts
      .length,
  ).toBeGreaterThan(0);

  const rank = given(
    "seo.domain.rank",
    "tranco",
    { domain: "stripe.com" },
    recorded("tranco", "domain-rank").answer,
  );
  expect(rank.kind).toBe("succeeded");
  expect(rank.outputProblems).toEqual([]);
  expect(rank.output).toMatchObject({ domain: "stripe.com" });
  expect((rank.output as { latest_rank: number }).latest_rank).toBeGreaterThan(
    0,
  );

  // Ashby & Workable expand `jobs.company.list` to 4-ATS automatic fallback; 404 maps to no_result.
  const ashbyJobs = given(
    "jobs.company.list",
    "ashby",
    { company: "linear" },
    recorded("ashby", "list-jobs").answer,
  );
  expect(ashbyJobs.kind).toBe("succeeded");
  expect(ashbyJobs.outputProblems).toEqual([]);
  expect(ashbyJobs.output).toMatchObject({ company: "linear", ats: "ashby" });
  expect((ashbyJobs.output as { jobs: unknown[] }).jobs.length).toBeGreaterThan(
    0,
  );
  expect(
    given(
      "jobs.company.list",
      "ashby",
      { company: "unknown-board" },
      { status: 404, headers: {}, body: { success: false } },
    ).kind,
  ).toBe("no_result");

  const workableJobs = given(
    "jobs.company.list",
    "workable",
    { company: "careers" },
    recorded("workable", "list-jobs").answer,
  );
  expect(workableJobs.kind).toBe("succeeded");
  expect(workableJobs.outputProblems).toEqual([]);
  expect(workableJobs.output).toMatchObject({
    company: "careers",
    ats: "workable",
  });
  expect(
    (workableJobs.output as { jobs: unknown[] }).jobs.length,
  ).toBeGreaterThan(0);
  expect(
    given(
      "jobs.company.list",
      "workable",
      { company: "unknown-board" },
      { status: 404, headers: {}, body: { error: "Not found" } },
    ).kind,
  ).toBe("no_result");

  const epmc = given(
    "papers.search",
    "europepmc",
    { query: "crispr", limit: 3 },
    recorded("europepmc", "search-papers").answer,
  );
  expect(epmc.kind).toBe("succeeded");
  expect(epmc.outputProblems).toEqual([]);
  expect(
    (epmc.output as { results: { title: string; url: string }[] }).results
      .length,
  ).toBeGreaterThan(0);
});

test("serves eBay, Walmart, Yelp, Tripadvisor, Kalshi, and Crossref capabilities", () => {
  const ebay = given(
    "ebay.products.search",
    "serpapi",
    {
      query: "coffee",
      sold: true,
      condition: "refurbished",
      sort: "price_asc",
    },
    recorded("serpapi", "ebay-search").answer,
  );
  expect(ebay.kind).toBe("succeeded");
  expect(ebay.outputProblems).toEqual([]);
  expect(
    (ebay.output as { products: { title: string; url: string }[] }).products
      .length,
  ).toBeGreaterThan(0);

  const walmart = given(
    "walmart.products.search",
    "serpapi",
    { query: "coffee", sort: "best_seller" },
    recorded("serpapi", "walmart-search").answer,
  );
  expect(walmart.kind).toBe("succeeded");
  expect(walmart.outputProblems).toEqual([]);
  expect(
    (walmart.output as { products: { title: string; url: string }[] }).products
      .length,
  ).toBeGreaterThan(0);

  const yelp = given(
    "yelp.businesses.search",
    "serpapi",
    { query: "Coffee", location: "New York, NY", sort: "rating" },
    recorded("serpapi", "yelp-search").answer,
  );
  expect(yelp.kind).toBe("succeeded");
  expect(yelp.outputProblems).toEqual([]);
  expect(
    (yelp.output as { businesses: { title: string; url: string }[] }).businesses
      .length,
  ).toBeGreaterThan(0);

  const trip = given(
    "tripadvisor.search",
    "serpapi",
    { query: "coffee", place_type: "restaurants" },
    recorded("serpapi", "tripadvisor-search").answer,
  );
  expect(trip.kind).toBe("succeeded");
  expect(trip.outputProblems).toEqual([]);
  expect(
    (trip.output as { places: { title: string; url: string }[] }).places.length,
  ).toBeGreaterThan(0);

  const kalshiRes = given(
    "prediction.markets.list",
    "kalshi",
    { status: "open", limit: 3 },
    recorded("kalshi", "list-events").answer,
  );
  expect(kalshiRes.kind).toBe("succeeded");
  expect(kalshiRes.outputProblems).toEqual([]);
  expect(
    (kalshiRes.output as { markets: { ticker: string; question: string }[] })
      .markets.length,
  ).toBeGreaterThan(0);

  const cr = given(
    "papers.search",
    "crossref",
    { query: "transformer", limit: 3 },
    recorded("crossref", "search-works").answer,
  );
  expect(cr.kind).toBe("succeeded");
  expect(cr.outputProblems).toEqual([]);
  expect(
    (cr.output as { results: { title: string; url: string }[] }).results.length,
  ).toBeGreaterThan(0);
});

test("serves CourtListener, OpenSanctions, Prospeo, and FullEnrich capabilities", () => {
  const cases = given(
    "legal.cases.search",
    "courtlistener",
    { query: "copyright", court: "dcd" },
    recorded("courtlistener", "search-opinions").answer,
  );
  expect(cases.kind).toBe("succeeded");
  expect(cases.outputProblems).toEqual([]);
  expect(
    (cases.output as { cases: { case_name: string; url: string }[] }).cases
      .length,
  ).toBeGreaterThan(0);

  const sanctions = given(
    "compliance.sanctions.search",
    "opensanctions",
    { query: "Wagner Group", limit: 3 },
    recorded("opensanctions", "search-entities").answer,
  );
  expect(sanctions.kind).toBe("succeeded");
  expect(sanctions.outputProblems).toEqual([]);
  expect(
    (sanctions.output as { entities: { id: string; name: string }[] }).entities
      .length,
  ).toBeGreaterThan(0);

  const person = given(
    "people.enrich",
    "prospeo",
    { linkedin_url: "https://www.linkedin.com/in/sample1954/" },
    recorded("prospeo", "enrich-person").answer,
  );
  expect(person.kind).toBe("succeeded");
  expect(person.outputProblems).toEqual([]);
  expect(person.output).toMatchObject({
    full_name: "Sample text 7381",
    company: "HubSpot",
    domain: "example.com",
  });

  expect(
    given(
      "people.enrich",
      "prospeo",
      { full_name: "ZzxqNonexistent PersonName999", domain: "example.com" },
      recorded("prospeo", "enrich-person-no-match").answer,
    ).kind,
  ).toBe("no_result");

  const feEmail = given(
    "people.email.find",
    "fullenrich",
    { full_name: "Jane Doe", domain: "example.com" },
    recorded("fullenrich", "get-enrichment").answer,
  );
  expect(feEmail.kind).toBe("succeeded");
  expect(feEmail.outputProblems).toEqual([]);
  expect(feEmail.output).toEqual({ email: "jane.doe@example.com" });

  const bb = given(
    "people.email.verify",
    "bounceban",
    { email: "jane.doe@example.com" },
    recorded("bounceban", "verify-single").answer,
  );
  expect(bb.kind).toBe("succeeded");
  expect(bb.outputProblems).toEqual([]);
  expect(bb.output).toEqual({ valid: true });

  expect(
    given(
      "people.email.verify",
      "bounceban",
      { email: "unknown@example.com" },
      {
        status: 200,
        headers: {},
        body: { status: "success", result: "unknown" },
      },
    ).kind,
  ).toBe("no_result");
});

test("SerpApi flights.search and DataForSEO Trustpilot capabilities satisfy contracts", () => {
  const flights = given(
    "flights.search",
    "serpapi",
    {
      departure_id: "SFO",
      arrival_id: "JFK",
      outbound_date: "2027-01-08",
      currency: "USD",
    },
    recorded("serpapi", "flights-search").answer,
  );
  expect(flights.kind).toBe("succeeded");
  expect(flights.outputProblems).toEqual([]);
  expect(flights.output).toMatchObject({
    currency: "USD",
  });
  expect(
    (
      flights.output as {
        flights: { departure_airport: string; arrival_airport: string }[];
      }
    ).flights[0],
  ).toMatchObject({
    departure_airport: "SFO",
    arrival_airport: "JFK",
  });

  const tpSearch = given(
    "trustpilot.businesses.search",
    "dataforseo",
    { query: "shopify", limit: 10 },
    recorded("dataforseo", "trustpilot-search-task-get").answer,
  );
  expect(tpSearch.kind).toBe("succeeded");
  expect(tpSearch.outputProblems).toEqual([]);
  expect(
    (
      tpSearch.output as {
        businesses: { title: string; domain: string; reviews_count?: number }[];
      }
    ).businesses[0],
  ).toMatchObject({
    title: "Sample text 1582",
    domain: "shopify.com",
  });

  const tpReviews = given(
    "trustpilot.reviews.list",
    "dataforseo",
    { domain: "shopify.com", sort_by: "recency", limit: 20 },
    recorded("dataforseo", "trustpilot-reviews-task-get").answer,
  );
  expect(tpReviews.kind).toBe("succeeded");
  expect(tpReviews.outputProblems).toEqual([]);
  expect(tpReviews.output).toMatchObject({
    domain: "shopify.com",
    title: "Sample text 1582",
  });
  expect(
    (tpReviews.output as { reviews: { rating: number }[] }).reviews.length,
  ).toBeGreaterThan(0);
});

test("economy.exchange.rates, economy.country.indicators, and wikipedia capabilities return normalized output from recorded fixtures", () => {
  const fx = given(
    "economy.exchange.rates",
    "frankfurter",
    { base: "USD", symbols: ["EUR", "GBP", "JPY", "CNY"] },
    recorded("frankfurter", "latest-rates").answer,
  );
  expect(fx.kind).toBe("succeeded");
  expect(fx.outputProblems).toEqual([]);
  expect(fx.output).toMatchObject({
    base: "USD",
    rates: {
      EUR: expect.any(Number),
      CNY: expect.any(Number),
    },
  });

  const wb = given(
    "economy.country.indicators",
    "world-bank",
    { country: "USA", indicator: "NY.GDP.MKTP.CD", limit: 5 },
    recorded("world-bank", "country-indicator").answer,
  );
  expect(wb.kind).toBe("succeeded");
  expect(wb.outputProblems).toEqual([]);
  expect(wb.output).toMatchObject({
    country_code: "USA",
    indicator_id: "NY.GDP.MKTP.CD",
  });
  expect(
    (wb.output as { observations: { year: string; value: number }[] })
      .observations.length,
  ).toBeGreaterThan(0);

  const wikiSearch = given(
    "wikipedia.articles.search",
    "wikipedia",
    { query: "Model Context Protocol", limit: 3 },
    recorded("wikipedia", "search-pages").answer,
  );
  expect(wikiSearch.kind).toBe("succeeded");
  expect(wikiSearch.outputProblems).toEqual([]);
  expect(
    (
      wikiSearch.output as {
        articles: { key: string; title: string; url: string }[];
      }
    ).articles[0],
  ).toMatchObject({
    key: "Sample text 16242",
    title: "Sample text 16243",
  });

  const wikiSummary = given(
    "wikipedia.article.summary",
    "wikipedia",
    { title: "PostgreSQL" },
    recorded("wikipedia", "get-summary").answer,
  );
  expect(wikiSummary.kind).toBe("succeeded");
  expect(wikiSummary.outputProblems).toEqual([]);
  expect(wikiSummary.output).toMatchObject({
    title: "Sample text 16229",
    wikibase_item: "Sample text 16231",
  });
});

test("DNS lookup returns TLSA by name with the resolver's TTL and text", () => {
  const input = { domain: "_25._tcp.mail.sys4.de", type: "TLSA" };
  expect(asked("domain.dns.lookup", "cloudflare-dns", input).query).toEqual({
    name: input.domain,
    type: "TLSA",
  });
  const dns = given(
    "domain.dns.lookup",
    "cloudflare-dns",
    input,
    recorded("cloudflare-dns", "resolve-tlsa").answer,
  );
  expect(dns.output).toEqual({
    records: [
      {
        name: "_25._tcp.mail.sys4.de",
        type: "TLSA",
        ttl: 3600,
        data: "3 1 1 ( 236831AEEAB41E7BD10DC14320600B245C791B338121383D5A2916F7EF97B49B )",
      },
    ],
  });
});

test("DNS lookup rejects unknown record types", () => {
  expect(
    capabilityProblemsOf("domain.dns.lookup", {
      domain: "example.com",
      type: "UNKNOWN",
    }),
  ).toEqual([expect.stringContaining("type")]);
});
