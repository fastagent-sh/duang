import type { Topic } from "../connections/topics";
import type { Locale } from "../locale-contract";
import type { Subject } from "./subjects";

/**
 * Shared directory taxonomy for `/data` (external data domains) and `/apps` (team workflows).
 * Exported via `@duang-ai/console/taxonomy` with zero runtime dependencies so both the self-hosted
 * console and `duang-cloud` web share a single source of truth.
 */
export const DATA_SECTIONS = [
  {
    id: "web-search",
    title: "Web, Search & Browser",
    titleZh: "网页、搜索与浏览器",
  },
  {
    id: "seo-ads",
    title: "SEO/GEO & Ads",
    titleZh: "SEO / GEO 与广告",
  },
  {
    id: "people-companies-jobs",
    title: "People, Companies & Jobs",
    titleZh: "人脉、企业与招聘信号",
  },
  {
    id: "social",
    title: "Social & Community Intel",
    titleZh: "社媒与社区情报",
  },
  {
    id: "ecommerce",
    title: "E-commerce & Marketplaces",
    titleZh: "电商与平台数据",
  },
  {
    id: "apps-reviews",
    title: "App Stores, Places & Reviews",
    titleZh: "应用商店、本地商户与评价",
  },
  {
    id: "public-records",
    title: "Public Records & Law",
    titleZh: "公开记录与法规",
  },
  {
    id: "finance-crypto",
    title: "Finance, Crypto & Macro",
    titleZh: "金融行情、加密与宏观",
  },
  {
    id: "research-media",
    title: "Research, Media & Utilities",
    titleZh: "科研论文、媒体与实用数据",
  },
] as const;

export type DataSectionId = (typeof DATA_SECTIONS)[number]["id"];

export const DATA_SECTION_BY_ID: Readonly<
  Record<DataSectionId, { readonly title: string; readonly titleZh: string }>
> = {
  "web-search": {
    title: "Web, Search & Browser",
    titleZh: "网页、搜索与浏览器",
  },
  "seo-ads": {
    title: "SEO/GEO & Ads",
    titleZh: "SEO / GEO 与广告",
  },
  "people-companies-jobs": {
    title: "People, Companies & Jobs",
    titleZh: "人脉、企业与招聘信号",
  },
  social: {
    title: "Social & Community Intel",
    titleZh: "社媒与社区情报",
  },
  ecommerce: {
    title: "E-commerce & Marketplaces",
    titleZh: "电商与平台数据",
  },
  "apps-reviews": {
    title: "App Stores, Places & Reviews",
    titleZh: "应用商店、本地商户与评价",
  },
  "public-records": {
    title: "Public Records & Law",
    titleZh: "公开记录与法规",
  },
  "finance-crypto": {
    title: "Finance, Crypto & Macro",
    titleZh: "金融行情、加密与宏观",
  },
  "research-media": {
    title: "Research, Media & Utilities",
    titleZh: "科研论文、媒体与实用数据",
  },
};

export const DATA_SECTION_OF_SUBJECT: Readonly<Record<Subject, DataSectionId>> =
  {
    // 1. Web, Search & Browser
    web: "web-search",
    "google-search": "web-search",
    "ai-models": "web-search",
    domains: "web-search",
    github: "web-search",
    packages: "web-search",
    security: "web-search",
    // 2. SEO/GEO & Ads
    seo: "seo-ads",
    "ai-search": "seo-ads",
    "google-trends": "seo-ads",
    "meta-ads": "seo-ads",
    "google-ads": "seo-ads",
    "linkedin-ads": "seo-ads",
    "tiktok-ads": "seo-ads",
    // 3. People, Companies & Jobs
    people: "people-companies-jobs",
    companies: "people-companies-jobs",
    creators: "people-companies-jobs",
    jobs: "people-companies-jobs",
    // 4. Social & Community Intel
    tiktok: "social",
    instagram: "social",
    youtube: "social",
    x: "social",
    linkedin: "social",
    facebook: "social",
    reddit: "social",
    threads: "social",
    bluesky: "social",
    telegram: "social",
    pinterest: "social",
    "hacker-news": "social",
    xiaohongshu: "social",
    douyin: "social",
    bilibili: "social",
    kuaishou: "social",
    wechat: "social",
    weibo: "social",
    zhihu: "social",
    // 5. E-commerce & Marketplaces
    amazon: "ecommerce",
    ebay: "ecommerce",
    walmart: "ecommerce",
    "tiktok-shop": "ecommerce",
    products: "ecommerce",
    "alibaba-1688": "ecommerce",
    jd: "ecommerce",
    taobao: "ecommerce",
    // 6. App Stores, Places & Reviews
    "app-store": "apps-reviews",
    "google-play": "apps-reviews",
    "google-maps": "apps-reviews",
    yelp: "apps-reviews",
    tripadvisor: "apps-reviews",
    trustpilot: "apps-reviews",
    // 7. Public Records & Law
    legal: "public-records",
    patents: "public-records",
    government: "public-records",
    compliance: "public-records",
    // 8. Finance, Crypto & Macro
    stocks: "finance-crypto",
    crypto: "finance-crypto",
    economy: "finance-crypto",
    "prediction-markets": "finance-crypto",
    // 9. Research, Media & Utilities
    papers: "research-media",
    healthcare: "research-media",
    podcasts: "research-media",
    spotify: "research-media",
    "google-flights": "research-media",
    weather: "research-media",
    wikipedia: "research-media",
  };

export const DATA_SECTION_OF_TOPIC: Readonly<Record<Topic, DataSectionId>> = {
  web: "web-search",
  cloud: "web-search",
  code: "web-search",
  monitoring: "web-search",
  seo: "seo-ads",
  ads: "seo-ads",
  analytics: "seo-ads",
  gtm: "people-companies-jobs",
  social: "social",
  ecommerce: "ecommerce",
  stocks: "finance-crypto",
  crypto: "finance-crypto",
  economy: "finance-crypto",
  "prediction-markets": "finance-crypto",
  payments: "finance-crypto",
  papers: "research-media",
  weather: "research-media",
  content: "research-media",
  messaging: "research-media",
  productivity: "research-media",
  support: "research-media",
};

export type DataRegion = "all" | "global" | "china";

export const REGION_FILTERABLE_DATA_SECTIONS: ReadonlySet<DataSectionId> =
  new Set(["social", "ecommerce"]);

const CHINA_DATA_SUBJECTS: ReadonlySet<Subject> = new Set([
  "xiaohongshu",
  "douyin",
  "bilibili",
  "kuaishou",
  "wechat",
  "weibo",
  "zhihu",
  "alibaba-1688",
  "jd",
  "taobao",
]);

export function dataRegionOfSubject(subject: Subject): "global" | "china" {
  return CHINA_DATA_SUBJECTS.has(subject) ? "china" : "global";
}

export const APP_SECTIONS = [
  {
    id: "workspace",
    title: "Workspace, Mail & Docs",
    titleZh: "办公协同、邮箱与文档",
  },
  {
    id: "projects",
    title: "Projects & Product Delivery",
    titleZh: "项目管理与产品交付",
  },
  {
    id: "engineering",
    title: "Engineering, Cloud & Databases",
    titleZh: "研发、云设施与数据库",
  },
  {
    id: "crm-support",
    title: "CRM, Sales Outbound & Support",
    titleZh: "CRM、外联与客服支持",
  },
  {
    id: "analytics-seo",
    title: "Analytics, Experiments & SEO Ops",
    titleZh: "数据分析、实验与 SEO 运维",
  },
  {
    id: "marketing-cms",
    title: "Marketing, Email & CMS",
    titleZh: "营销自动化、发信与 CMS",
  },
  {
    id: "commerce-billing",
    title: "Commerce, Banking & Billing",
    titleZh: "收款、企业银行与财务",
  },
  {
    id: "social-ads",
    title: "Social & Ad Accounts",
    titleZh: "社媒与广告投放账号",
  },
] as const;

export type AppSectionId = (typeof APP_SECTIONS)[number]["id"];

export const APP_SECTION_BY_ID: Readonly<
  Record<AppSectionId, { readonly title: string; readonly titleZh: string }>
> = {
  workspace: {
    title: "Workspace, Mail & Docs",
    titleZh: "办公协同、邮箱与文档",
  },
  projects: {
    title: "Projects & Product Delivery",
    titleZh: "项目管理与产品交付",
  },
  engineering: {
    title: "Engineering, Cloud & Databases",
    titleZh: "研发、云设施与数据库",
  },
  "crm-support": {
    title: "CRM, Sales Outbound & Support",
    titleZh: "CRM、外联与客服支持",
  },
  "analytics-seo": {
    title: "Analytics, Experiments & SEO Ops",
    titleZh: "数据分析、实验与 SEO 运维",
  },
  "marketing-cms": {
    title: "Marketing, Email & CMS",
    titleZh: "营销自动化、发信与 CMS",
  },
  "commerce-billing": {
    title: "Commerce, Banking & Billing",
    titleZh: "收款、企业银行与财务",
  },
  "social-ads": {
    title: "Social & Ad Accounts",
    titleZh: "社媒与广告投放账号",
  },
};

export const APP_SECTION_OF_PROVIDER: Readonly<Record<string, AppSectionId>> = {
  // 1. Workspace, Mail & Docs
  gmail: "workspace",
  "zoho-mail": "workspace",
  "google-drive": "workspace",
  notion: "workspace",
  airtable: "workspace",
  feishu: "workspace",
  lark: "workspace",
  wecom: "workspace",
  dingtalk: "workspace",
  "whatsapp-business": "workspace",
  "google-docs": "workspace",
  "google-sheets": "workspace",
  "google-calendar": "workspace",
  microsoft365: "workspace",
  slack: "workspace",
  discord: "workspace",
  telegram: "workspace",
  calcom: "workspace",
  calendly: "workspace",
  docusign: "workspace",
  pandadoc: "workspace",
  figma: "workspace",
  // 2. Projects & Product Delivery
  linear: "projects",
  atlassian: "projects",
  asana: "projects",
  clickup: "projects",
  trello: "projects",
  // 3. Engineering, Cloud & Databases
  github: "engineering",
  gitlab: "engineering",
  circleci: "engineering",
  pulumi: "engineering",
  cloudflare: "engineering",
  browserbase: "engineering",
  steel: "engineering",
  vercel: "engineering",
  netlify: "engineering",
  fly: "engineering",
  railway: "engineering",
  render: "engineering",
  digitalocean: "engineering",
  hetzner: "engineering",
  linode: "engineering",
  supabase: "engineering",
  neon: "engineering",
  planetscale: "engineering",
  turso: "engineering",
  upstash: "engineering",
  "google-bigquery": "engineering",
  snowflake: "engineering",
  datadog: "engineering",
  sentry: "engineering",
  axiom: "engineering",
  honeycomb: "engineering",
  pagerduty: "engineering",
  incidentio: "engineering",
  statuspage: "engineering",
  doppler: "engineering",
  infisical: "engineering",
  "openai-admin": "engineering",
  langfuse: "engineering",
  // 4. CRM, Sales Outbound & Support
  salesforce: "crm-support",
  hubspot: "crm-support",
  attio: "crm-support",
  pipedrive: "crm-support",
  instantly: "crm-support",
  lemlist: "crm-support",
  partnerstack: "crm-support",
  zendesk: "crm-support",
  intercom: "crm-support",
  front: "crm-support",
  // 5. Analytics, Experiments & SEO Ops
  "google-analytics": "analytics-seo",
  "google-search-console": "analytics-seo",
  "google-tag-manager": "analytics-seo",
  posthog: "analytics-seo",
  mixpanel: "analytics-seo",
  growthbook: "analytics-seo",
  launchdarkly: "analytics-seo",
  statsig: "analytics-seo",
  // 6. Marketing, Email & CMS
  braze: "marketing-cms",
  customerio: "marketing-cms",
  kit: "marketing-cms",
  klaviyo: "marketing-cms",
  loops: "marketing-cms",
  mailchimp: "marketing-cms",
  postmark: "marketing-cms",
  resend: "marketing-cms",
  sendgrid: "marketing-cms",
  beehiiv: "marketing-cms",
  webflow: "marketing-cms",
  wordpress: "marketing-cms",
  devto: "marketing-cms",
  // 7. Commerce, Banking & Billing
  shopify: "commerce-billing",
  mercury: "commerce-billing",
  ramp: "commerce-billing",
  stripe: "commerce-billing",
  paypal: "commerce-billing",
  paddle: "commerce-billing",
  polar: "commerce-billing",
  quickbooks: "commerce-billing",
  xero: "commerce-billing",
  // 8. Social & Ad Accounts
  x: "social-ads",
  youtube: "social-ads",
  pinterest: "social-ads",
  postiz: "social-ads",
  "google-ads": "social-ads",
  "meta-ads": "social-ads",
  "tiktok-ads": "social-ads",
  redditads: "social-ads",
};

const APP_SECTION_OF_TOPIC: Readonly<Record<Topic, AppSectionId>> = {
  productivity: "workspace",
  messaging: "workspace",
  code: "engineering",
  cloud: "engineering",
  monitoring: "engineering",
  gtm: "crm-support",
  support: "crm-support",
  analytics: "analytics-seo",
  seo: "analytics-seo",
  web: "analytics-seo",
  content: "marketing-cms",
  payments: "commerce-billing",
  ecommerce: "commerce-billing",
  stocks: "commerce-billing",
  crypto: "commerce-billing",
  economy: "commerce-billing",
  "prediction-markets": "commerce-billing",
  social: "social-ads",
  ads: "social-ads",
  papers: "workspace",
  weather: "workspace",
};

export function dataSectionOfSubject(
  subject: Subject,
  fallbackTopic?: Topic,
): DataSectionId {
  return (
    DATA_SECTION_OF_SUBJECT[subject] ??
    (fallbackTopic !== undefined
      ? DATA_SECTION_OF_TOPIC[fallbackTopic]
      : "research-media")
  );
}

export function dataSectionOfTopic(topic: Topic | undefined): DataSectionId {
  return topic === undefined ? "research-media" : DATA_SECTION_OF_TOPIC[topic];
}

export function appSectionOfProvider(
  providerName: string,
  fallbackTopic?: Topic,
): AppSectionId {
  return (
    APP_SECTION_OF_PROVIDER[providerName] ??
    (fallbackTopic !== undefined
      ? APP_SECTION_OF_TOPIC[fallbackTopic]
      : "workspace")
  );
}

export const BUILT_FOR_ROLES = [
  {
    id: "gtm",
    label: "B2B Sales & GTM",
    labelZh: "B2B 增长与外联",
    dataSections: [
      "people-companies-jobs",
      "public-records",
      "apps-reviews",
      "web-search",
    ] as readonly DataSectionId[],
    appSections: [
      "crm-support",
      "workspace",
      "marketing-cms",
    ] as readonly AppSectionId[],
  },
  {
    id: "marketing",
    label: "SEO, GEO & Social",
    labelZh: "SEO / GEO 与社媒",
    dataSections: [
      "seo-ads",
      "social",
      "apps-reviews",
      "web-search",
    ] as readonly DataSectionId[],
    appSections: [
      "analytics-seo",
      "marketing-cms",
      "social-ads",
    ] as readonly AppSectionId[],
  },
  {
    id: "engineering",
    label: "AI Agents & Engineering",
    labelZh: "AI Agent 与研发运维",
    dataSections: [
      "web-search",
      "research-media",
      "apps-reviews",
    ] as readonly DataSectionId[],
    appSections: [
      "engineering",
      "projects",
      "analytics-seo",
      "workspace",
    ] as readonly AppSectionId[],
  },
  {
    id: "commerce-research",
    label: "E-commerce & Research",
    labelZh: "跨境卖家与投研尽调",
    dataSections: [
      "ecommerce",
      "finance-crypto",
      "public-records",
      "research-media",
      "social",
    ] as readonly DataSectionId[],
    appSections: [
      "commerce-billing",
      "workspace",
      "social-ads",
      "marketing-cms",
    ] as readonly AppSectionId[],
  },
] as const;

export type BuiltForRoleId = (typeof BUILT_FOR_ROLES)[number]["id"];

export function isBuiltForRole(
  value: string | undefined,
): value is BuiltForRoleId {
  return BUILT_FOR_ROLES.some((role) => role.id === value);
}

export function isDataRegion(
  value: string | undefined,
): value is Exclude<DataRegion, "all"> {
  return value === "global" || value === "china";
}

export function matchesDataRole(
  subject: Subject,
  fallbackTopic: Topic | undefined,
  role: BuiltForRoleId,
): boolean {
  const spec = BUILT_FOR_ROLES.find((r) => r.id === role);
  if (spec === undefined) return true;
  const section = dataSectionOfSubject(subject, fallbackTopic);
  return spec.dataSections.includes(section);
}

export function matchesAppRole(
  providerName: string,
  fallbackTopic: Topic | undefined,
  role: BuiltForRoleId,
): boolean {
  const spec = BUILT_FOR_ROLES.find((r) => r.id === role);
  if (spec === undefined) return true;
  const section = appSectionOfProvider(providerName, fallbackTopic);
  return spec.appSections.includes(section);
}

export function dataSectionTitle(
  id: DataSectionId,
  locale: Locale = "en",
): string {
  return locale === "zh-cn"
    ? DATA_SECTION_BY_ID[id].titleZh
    : DATA_SECTION_BY_ID[id].title;
}

export function appSectionTitle(
  id: AppSectionId,
  locale: Locale = "en",
): string {
  return locale === "zh-cn"
    ? APP_SECTION_BY_ID[id].titleZh
    : APP_SECTION_BY_ID[id].title;
}

function groupBySection<Id extends string, Item>(
  order: readonly { readonly id: Id; readonly title: string }[],
  items: readonly Item[],
  sectionOf: (item: Item) => Id,
): { id: Id; title: string; items: Item[] }[] {
  const buckets = new Map<Id, Item[]>();
  for (const item of items) {
    const id = sectionOf(item);
    const list = buckets.get(id);
    if (list === undefined) buckets.set(id, [item]);
    else list.push(item);
  }
  const result: { id: Id; title: string; items: Item[] }[] = [];
  for (const { id, title } of order) {
    const own = buckets.get(id);
    if (own !== undefined && own.length > 0) {
      result.push({ id, title, items: own });
    }
  }
  return result;
}

export function dataSectionsOfSubjects<Item>(
  items: readonly Item[],
  subjectOf: (item: Item) => Subject,
  fallbackTopicOf: (item: Item) => Topic | undefined,
): { id: DataSectionId; title: string; items: Item[] }[] {
  return groupBySection(DATA_SECTIONS, items, (item) =>
    dataSectionOfSubject(subjectOf(item), fallbackTopicOf(item)),
  );
}

export function dataSectionsOfProviders<Item>(
  items: readonly Item[],
  topicOf: (item: Item) => Topic | undefined,
): { id: DataSectionId; title: string; items: Item[] }[] {
  return groupBySection(DATA_SECTIONS, items, (item) =>
    dataSectionOfTopic(topicOf(item)),
  );
}

export function appSectionsOfProviders<Item>(
  items: readonly Item[],
  providerNameOf: (item: Item) => string,
  fallbackTopicOf: (item: Item) => Topic | undefined,
): { id: AppSectionId; title: string; items: Item[] }[] {
  return groupBySection(APP_SECTIONS, items, (item) =>
    appSectionOfProvider(providerNameOf(item), fallbackTopicOf(item)),
  );
}
