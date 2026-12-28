import type { Topic } from "@duang-ai/engine/definition";

/**
 * What each topic is, for whoever calls the API: a topic's name alone does not say what is under
 * it, and a caller decides whether to look in it by reading this. Every topic is here, which the
 * type checks. A summary says what can be had under the topic, naming the platforms and tools a
 * caller asks for by name (X, GitHub, Google Ads), and not which providers supply it, which the
 * catalog says and changes. Whoever adds to a topic checks that its summary still says what is in it.
 */
export const TOPIC_WORDS: Readonly<
  Record<Topic, { readonly title: string; readonly summary: string }>
> = {
  gtm: {
    title: "Sales leads & CRM",
    summary:
      "Companies and people to sell to: work emails and phone numbers, company profiles, funding rounds, technology stacks, job postings, LinkedIn profiles, creators and influencers, competitors' ads and local businesses on Google Maps; and the team's own CRM and outreach tools.",
  },
  seo: {
    title: "SEO & keywords",
    summary:
      "Google keyword volumes, ideas and trends, search results and rankings, backlinks, competitors and site traffic, page audits, what AI assistants answer for a prompt, and Amazon keywords; and the team's own Search Console and Analytics.",
  },
  web: {
    title: "Web search & pages",
    summary:
      "Search the web, news and images; read a page or scrape a site; list a site's pages; look up a domain's DNS and registration; and run scrapers and browser agents.",
  },
  crypto: {
    title: "Crypto",
    summary:
      "Coin prices and history, market caps, perpetual funding rates and open interest, wallet balances and holdings, NFTs, DeFi and on-chain data, and exchange order books; and the team's own exchange accounts.",
  },
  "prediction-markets": {
    title: "Prediction markets",
    summary:
      "Questions people bet on, such as elections and events, with their odds, order books and trader leaderboards.",
  },
  stocks: {
    title: "Stocks & filings",
    summary:
      "Stock, index and currency prices and history, ticker symbols, and what US public companies file with the SEC, including the numbers in their statements.",
  },
  economy: {
    title: "Economic data",
    summary:
      "Macroeconomic time series from the Federal Reserve's FRED, such as interest rates, inflation, employment, money and output.",
  },
  papers: {
    title: "Papers & law",
    summary:
      "Scholarly papers, authors, institutions and who cites whom; and US statutes, regulations and rulemaking.",
  },
  social: {
    title: "Social media",
    summary:
      "Profiles, posts, videos, comments, search and trends on X, Reddit, YouTube, TikTok, Instagram, LinkedIn, Facebook, Threads, Bluesky, Telegram, Hacker News and Chinese platforms such as Douyin, Xiaohongshu, Bilibili and Weibo; creators' contacts and audiences; and the team's own X, YouTube and Pinterest accounts.",
  },
  cloud: {
    title: "Cloud & hosting",
    summary:
      "The team's cloud accounts: servers, deployments, databases, DNS, secrets, and usage and costs.",
  },
  weather: {
    title: "Weather & air quality",
    summary:
      "Weather now, forecasts and history, and air quality, for a place.",
  },
  ecommerce: {
    title: "Shopping & app stores",
    summary:
      "Products, prices, offers, reviews, sellers and sales estimates on Amazon, Taobao, JD, 1688, TikTok Shop and online stores in general; and apps and reviews on Google Play and the App Store.",
  },
  code: {
    title: "Code & CI",
    summary:
      "Trending GitHub repositories; and the team's repositories, pull requests, issues and CI pipelines on GitHub, GitLab and CircleCI.",
  },
  monitoring: {
    title: "Monitoring & incidents",
    summary:
      "The team's logs, metrics, traces, errors, alerts, dashboards, on-call schedules, incidents and status pages.",
  },
  ads: {
    title: "Advertising",
    summary:
      "Competitors' ads from the Google, Meta, LinkedIn and TikTok ad libraries; and the team's own Google Ads and Reddit Ads campaigns and results.",
  },
  analytics: {
    title: "Analytics & experiments",
    summary:
      "Search trends, competitors' site traffic, app store listings, what AI assistants answer, and benchmarks and prices of AI models; and the team's own product analytics, feature flags and experiments.",
  },
  payments: {
    title: "Payments & finance",
    summary:
      "The team's bank accounts and transfers, cards and spend, invoices and accounting, and billing and subscriptions.",
  },
  messaging: {
    title: "Email & messaging",
    summary:
      "The team's transactional and marketing email, newsletters, campaigns, chat messages on Slack, Discord and Telegram, and scheduled social posts.",
  },
  content: {
    title: "Publishing & media",
    summary:
      "Music search; and the team's newsletters, blog posts, websites and CMS content, YouTube videos and documents.",
  },
  productivity: {
    title: "Docs & projects",
    summary:
      "The team's tasks, issues and projects, documents and wikis, spreadsheets, calendars and bookings, designs, mail and files, and documents to sign.",
  },
  support: {
    title: "Customer support",
    summary:
      "The team's support inbox, customer conversations and tickets, help articles, and customer messaging campaigns.",
  },
};
