import type { ConnectableProvider } from "./connections-queries";

export type Topic = NonNullable<ConnectableProvider["topics"]>[number];

/**
 * What a topic is called to a person, in the order the pages list them. Every topic the server
 * knows is here, which the type checks.
 */
export const LABELS: Record<Topic, string> = {
  gtm: "GTM & sales leads",
  seo: "SEO",
  web: "Web",
  crypto: "Crypto",
  "prediction-markets": "Prediction markets",
  stocks: "Stocks",
  economy: "Economic data",
  papers: "Academic papers",
  social: "Social & communities",
  cloud: "Cloud",
  weather: "Weather",
  ecommerce: "E-commerce",
  code: "Code & CI",
  monitoring: "Monitoring & incidents",
  ads: "Advertising",
  analytics: "Analytics & experiments",
  payments: "Payments & finance",
  messaging: "Messaging & email",
  content: "Content & publishing",
  productivity: "Docs & projects",
  support: "Customer support",
};

export const LABELS_ZH: Readonly<Record<Topic, string>> = {
  gtm: "销售与获客",
  seo: "SEO 与搜索",
  web: "网页与抓取",
  crypto: "加密货币",
  "prediction-markets": "预测市场",
  stocks: "股票与财报",
  economy: "宏观经济",
  papers: "学术论文",
  social: "社交与社区",
  cloud: "云与基础设施",
  weather: "天气与环境",
  ecommerce: "电商与商品",
  code: "代码与研发",
  monitoring: "监控与告警",
  ads: "广告素材",
  analytics: "数据分析与实验",
  payments: "支付与财务",
  messaging: "消息与邮件",
  content: "内容与发布",
  productivity: "文档与协作",
  support: "客户支持",
};

export function topicLabel(
  topic: Topic,
  locale: "en" | "zh-cn" = "en",
): string {
  return locale === "zh-cn" ? LABELS_ZH[topic] : LABELS[topic];
}

/** The topics, in the order the pages list them. */
export const TOPICS = Object.keys(LABELS) as Topic[];
