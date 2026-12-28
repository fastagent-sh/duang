import { TOPICS, type Topic } from "../connections/topics";
import type { CapabilitySummary } from "./sources-queries";

export type Subject = CapabilitySummary["subject"];

/**
 * What a subject is called to a person. Every subject the server knows is here, which the type
 * checks.
 */
export const SUBJECTS: Record<Subject, { title: string }> = {
  "ai-models": { title: "AI models" },
  "ai-search": { title: "AI search" },
  "alibaba-1688": { title: "1688" },
  amazon: { title: "Amazon" },
  "app-store": { title: "App Store" },
  bilibili: { title: "Bilibili" },
  bluesky: { title: "Bluesky" },
  companies: { title: "Companies" },
  compliance: { title: "Sanctions & compliance" },
  creators: { title: "Creators" },
  crypto: { title: "Crypto" },
  domains: { title: "Domains" },
  douyin: { title: "Douyin" },
  ebay: { title: "eBay" },
  economy: { title: "Economic data" },
  facebook: { title: "Facebook" },
  github: { title: "GitHub" },
  "google-ads": { title: "Google Ads" },
  "google-flights": { title: "Google Flights" },
  "google-maps": { title: "Google Maps" },
  "google-play": { title: "Google Play" },
  "google-search": { title: "Google Search" },
  "google-trends": { title: "Google Trends" },
  government: { title: "Government contracts" },
  "hacker-news": { title: "Hacker News" },
  healthcare: { title: "Clinical & drugs" },
  instagram: { title: "Instagram" },
  jd: { title: "JD.com" },
  jobs: { title: "Jobs" },
  kuaishou: { title: "Kuaishou" },
  legal: { title: "US law" },
  linkedin: { title: "LinkedIn" },
  "linkedin-ads": { title: "LinkedIn Ads" },
  "meta-ads": { title: "Meta Ads" },
  packages: { title: "Packages" },
  papers: { title: "Scholarly papers" },
  patents: { title: "Patents" },
  people: { title: "People" },
  pinterest: { title: "Pinterest" },
  podcasts: { title: "Podcasts" },
  "prediction-markets": { title: "Prediction markets" },
  products: { title: "Products" },
  reddit: { title: "Reddit" },
  security: { title: "Security & CVEs" },
  seo: { title: "SEO" },
  spotify: { title: "Spotify" },
  stocks: { title: "Stocks" },
  taobao: { title: "Taobao & Tmall" },
  telegram: { title: "Telegram" },
  threads: { title: "Threads" },
  tiktok: { title: "TikTok" },
  "tiktok-ads": { title: "TikTok Ads" },
  "tiktok-shop": { title: "TikTok Shop" },
  tripadvisor: { title: "Tripadvisor" },
  trustpilot: { title: "Trustpilot" },
  walmart: { title: "Walmart" },
  weather: { title: "Weather & air" },
  web: { title: "Web" },
  wechat: { title: "WeChat" },
  weibo: { title: "Weibo" },
  wikipedia: { title: "Wikipedia" },
  x: { title: "X" },
  xiaohongshu: { title: "Xiaohongshu" },
  yelp: { title: "Yelp" },
  youtube: { title: "YouTube" },
  zhihu: { title: "Zhihu" },
};

export const SUBJECTS_ZH: Readonly<Record<Subject, string>> = {
  "ai-models": "AI 模型与定价",
  "ai-search": "AI 搜索",
  "alibaba-1688": "1688",
  amazon: "亚马逊",
  "app-store": "App Store",
  bilibili: "哔哩哔哩",
  bluesky: "Bluesky",
  companies: "公司情报",
  compliance: "制裁与合规黑名单",
  creators: "创作者",
  crypto: "加密货币",
  domains: "域名与 DNS",
  douyin: "抖音",
  ebay: "eBay",
  economy: "宏观经济",
  facebook: "Facebook",
  github: "GitHub",
  "google-ads": "Google 广告",
  "google-flights": "Google 航班",
  "google-maps": "Google 地图",
  "google-play": "Google Play",
  "google-search": "Google 搜索",
  "google-trends": "Google 趋势",
  government: "政府采购合同",
  "hacker-news": "Hacker News",
  healthcare: "临床试验与药品",
  instagram: "Instagram",
  jd: "京东",
  jobs: "招聘职位",
  kuaishou: "快手",
  legal: "美国法律",
  linkedin: "领英",
  "linkedin-ads": "领英广告",
  "meta-ads": "Meta 广告",
  packages: "开源软件包",
  papers: "学术论文",
  patents: "专利检索",
  people: "联系人",
  pinterest: "Pinterest",
  podcasts: "播客",
  "prediction-markets": "预测市场",
  products: "商品比价",
  reddit: "Reddit",
  security: "漏洞与安全审计",
  seo: "SEO 与外链",
  spotify: "Spotify",
  stocks: "美股与财报",
  taobao: "淘宝与天猫",
  telegram: "Telegram",
  threads: "Threads",
  tiktok: "TikTok",
  "tiktok-ads": "TikTok 广告",
  "tiktok-shop": "TikTok Shop",
  tripadvisor: "Tripadvisor",
  trustpilot: "Trustpilot",
  walmart: "Walmart",
  weather: "天气与空气",
  web: "网页抓取与搜索",
  wechat: "微信公众号",
  weibo: "微博",
  wikipedia: "维基百科",
  x: "X (Twitter)",
  xiaohongshu: "小红书",
  yelp: "Yelp",
  youtube: "YouTube",
  zhihu: "知乎",
};

export function subjectTitle(
  subject: Subject,
  locale: "en" | "zh-cn" = "en",
): string {
  return locale === "zh-cn" ? SUBJECTS_ZH[subject] : SUBJECTS[subject].title;
}

export const subjectPath = (teamId: string, subject: string) =>
  `/teams/${teamId}/data/subjects/${encodeURIComponent(subject)}`;

export const capabilityPath = (teamId: string, name: string) =>
  `/teams/${teamId}/data/capabilities/${encodeURIComponent(name)}`;

export const isSubject = (name: string): name is Subject =>
  Object.hasOwn(SUBJECTS, name);

export type SubjectGroup = {
  subject: Subject;
  title: string;
  capabilities: readonly CapabilitySummary[];
  /** The topic most of its capabilities are about first. */
  topic: Topic;
  /**
   * Whether a connection of the team that serves it stopped working, which a person has to mend. What
   * is not connected is not said here: the catalog is what exists, and what to connect is on the
   * sources.
   */
  paused: boolean;
};

/** The topic that most of the capabilities are about first; of equal ones, the first in the order of the topics. */
function topicOf(capabilities: readonly CapabilitySummary[]): Topic {
  const votes = new Map<Topic, number>();
  for (const one of capabilities) {
    const first = one.topics[0];
    if (first !== undefined) votes.set(first, (votes.get(first) ?? 0) + 1);
  }
  const ranked = TOPICS.filter((topic) => votes.has(topic)).sort(
    (a, b) => (votes.get(b) ?? 0) - (votes.get(a) ?? 0),
  );
  return ranked[0] ?? "web";
}

/** The capabilities by what they are about, the subject with most of them first. */
export function groupSubjects(
  capabilities: readonly CapabilitySummary[],
): SubjectGroup[] {
  const by = new Map<Subject, CapabilitySummary[]>();
  for (const one of capabilities)
    by.set(one.subject, [...(by.get(one.subject) ?? []), one]);
  return [...by]
    .map(([subject, own]) => ({
      subject,
      title: SUBJECTS[subject].title,
      capabilities: own,
      topic: topicOf(own),
      paused: own.some((one) => one.state === "needs_attention"),
    }))
    .sort(
      (a, b) =>
        b.capabilities.length - a.capabilities.length ||
        a.title.localeCompare(b.title),
    );
}
