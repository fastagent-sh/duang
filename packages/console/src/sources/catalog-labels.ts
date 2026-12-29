import type { Locale } from "../locale-contract";
import type { AppSectionId, DataSectionId } from "./sections";
import type { Subject } from "./subjects";

type Label = readonly [en: string, zh: string];
const categories: Record<AppSectionId | DataSectionId, Label> = {
  "web-search": ["Web", "网页"],
  "seo-ads": ["SEO & Ads", "SEO 与广告"],
  "people-companies-jobs": ["People", "人脉与企业"],
  social: ["Social", "社交"],
  ecommerce: ["Commerce", "电商"],
  "apps-reviews": ["Reviews", "评价"],
  "public-records": ["Public records", "公共记录"],
  "finance-crypto": ["Finance", "金融"],
  "research-media": ["Research", "研究"],
  workspace: ["Workspace", "办公"],
  projects: ["Projects", "项目"],
  engineering: ["Engineering", "研发"],
  "crm-support": ["Sales", "销售"],
  "analytics-seo": ["Analytics", "分析"],
  "marketing-cms": ["Marketing", "营销"],
  "commerce-billing": ["Commerce", "商务"],
  "social-ads": ["Social", "社交"],
};
export function categoryLabel(
  id: AppSectionId | DataSectionId,
  locale: Locale,
) {
  return categories[id][locale === "zh-cn" ? 1 : 0];
}

const subjects: Partial<Record<Subject, Label>> = {
  web: ["Images, news & site audits", "图片、新闻与网站检测"],
  "google-search": [
    "Keywords, suggestions & volume",
    "关键词、搜索建议与搜索量",
  ],
  packages: ["Library documentation", "开源库文档"],
  domains: ["DNS & registration records", "DNS 与域名注册信息"],
  security: ["Vulnerability reports", "漏洞报告"],
  "ai-models": ["Models & pricing", "模型与价格"],
  github: ["Trending repositories", "热门仓库"],
  seo: ["Backlinks & anchor text", "外链与锚文本"],
  "google-trends": [
    "Interest over time & related searches",
    "热度趋势与相关搜索",
  ],
  "meta-ads": ["Ad library & video transcripts", "广告库与视频转录"],
  "ai-search": ["AI answer monitoring", "AI 回答监测"],
  "google-ads": ["Advertiser & creative search", "广告主与素材搜索"],
  "linkedin-ads": ["Ad library", "广告库"],
  "tiktok-ads": ["Ad library", "广告库"],
};
export function subjectLabel(subject: Subject, locale: Locale) {
  return subjects[subject]?.[locale === "zh-cn" ? 1 : 0];
}

const apps: ReadonlyMap<string, Label> = new Map<string, Label>([
  ["lark", ["Chat, email & shared docs", "聊天、邮件与共享文档"]],
  ["zoho-mail", ["Search, read & send email", "搜索、阅读与发送邮件"]],
  ["airtable", ["Bases, tables & records", "数据库、表与记录"]],
  ["calcom", ["Manage bookings & availability", "预约与可用时间"]],
  ["calendly", ["Events, scheduling & invitees", "日程、预约与受邀人"]],
  ["dingtalk", ["Group chats & direct messages", "群聊与私信"]],
  ["discord", ["Servers, channels & threads", "服务器、频道与讨论串"]],
  ["feishu", ["Chat, email & shared docs", "聊天、邮件与共享文档"]],
  ["figma", ["Files, versions & comments", "文件、版本与评论"]],
  ["gmail", ["Search, read & send email", "搜索、阅读与发送邮件"]],
  ["google-calendar", ["Events & availability", "日程与可用时间"]],
  ["google-docs", ["Read & edit documents", "阅读与编辑文档"]],
  [
    "google-drive",
    ["Files, folders & shared drives", "文件、文件夹与共享云端硬盘"],
  ],
  ["google-sheets", ["Read & update spreadsheets", "读取与更新电子表格"]],
  ["notion", ["Pages, databases & comments", "页面、数据库与评论"]],
  ["pandadoc", ["Documents, templates & recipients", "文档、模板与收件人"]],
  ["slack", ["Channels, threads & messages", "频道、讨论串与消息"]],
  ["telegram", ["Send & edit messages", "发送与编辑消息"]],
  ["wecom", ["Team messaging", "团队消息"]],
  ["whatsapp-business", ["Messages & templates", "消息与模板"]],
]);
export function appLabel(name: string, locale: Locale, summary: string) {
  return (
    apps.get(name)?.[locale === "zh-cn" ? 1 : 0] ??
    summary
      .replace(/^A (?:team|member)'s [^:]+: /, "")
      .split(/[。；;]|\. /, 1)[0] ??
    summary
  );
}
