import { LABELS_ZH } from "./connections/topics";
import type { Locale } from "./locale-contract";
import { SUBJECTS_ZH } from "./sources/subjects";

export { LABELS_ZH as TOPICS_ZH, SUBJECTS_ZH };

export interface LocalizedCatalogEntry {
  readonly title: string;
  readonly summary: string;
}

export const CAPABILITIES_ZH: Readonly<Record<string, LocalizedCatalogEntry>> =
  {
    "ads.google.search": {
      title: "搜索 Google 广告透明度中心",
      summary:
        "在 Google 广告透明度中心按域名查询公开的搜索、展示与 YouTube 广告。",
    },
    "ads.linkedin.search": {
      title: "搜索领英广告库",
      summary: "按公司或关键词查询领英公开 B2B 广告文案与版式。",
    },
    "ads.meta.search": {
      title: "搜索 Meta 广告库",
      summary:
        "按品牌或关键词查询公开的 Facebook 与 Instagram 广告文案、行动号召与落地页。",
    },
    "ads.meta.transcript": {
      title: "提取 Meta 视频广告字幕",
      summary: "按广告 ID 提取 Meta 广告库视频广告的口播逐字稿。",
    },
    "ads.tiktok.search": {
      title: "搜索 TikTok 广告库",
      summary: "按品牌或关键词查询公开的 TikTok 广告主名称与投放周期。",
    },
    "air.quality.current": {
      title: "查询实时空气质量",
      summary: "获取指定地点的当前空气质量指数（AQI）。",
    },
    "ai.search.monitor": {
      title: "监测 AI 搜索回答",
      summary: "向 AI 搜索助手提交提示词并获取回答正文与引用来源。",
    },
    "alibaba1688.products.search": {
      title: "搜索 1688 批发商品",
      summary: "搜索阿里巴巴 1688 货源与工厂批发商品列表、人民币价格与供应商。",
    },
    "amazon.autocomplete.suggest": {
      title: "获取亚马逊搜索联想词",
      summary: "按搜索前缀获取亚马逊搜索框实时自动补全关键词建议。",
    },
    "amazon.bestsellers.list": {
      title: "获取亚马逊类目热销榜",
      summary: "按类目路径获取亚马逊 Best Sellers 榜单商品、排名、价格与评分。",
    },
    "amazon.category.products": {
      title: "获取亚马逊类目商品",
      summary: "按亚马逊类目节点 ID 浏览该类目下的商品列表、价格与评分。",
    },
    "amazon.deals.list": {
      title: "获取亚马逊今日优惠",
      summary: "拉取亚马逊实时促销与折扣商品、折后价、原价与折扣力度。",
    },
    "amazon.keywords.ideas": {
      title: "获取亚马逊相关关键词",
      summary: "根据种子词发现亚马逊相关购物搜索词及月度搜索量。",
    },
    "amazon.keywords.volume": {
      title: "查询亚马逊关键词搜索量",
      summary: "批量查询购物关键词在亚马逊站点的月度预估搜索量。",
    },
    "amazon.product.competitors": {
      title: "查找亚马逊竞品 ASIN",
      summary: "按共享搜索排名关键词找出目标 ASIN 的主要亚马逊竞品。",
    },
    "amazon.product.get": {
      title: "获取亚马逊商品详情",
      summary: "按 ASIN 获取亚马逊商品标题、品牌、价格、评分、评论数与链接。",
    },
    "amazon.product.gtin": {
      title: "查询亚马逊 ASIN 对应条码",
      summary: "按 ASIN 查询对应的 GTIN / UPC / EAN / ISBN 商品条码。",
    },
    "amazon.product.keywords": {
      title: "反查亚马逊 ASIN 排名词",
      summary:
        "反查目标 ASIN 在亚马逊自然搜索中获得排名的关键词、排名位次与搜索量。",
    },
    "amazon.product.offers": {
      title: "获取亚马逊商品卖家报价",
      summary:
        "按 ASIN 拉取亚马逊商品全部卖家报价、运费、成色、FBA/Prime 与 Buy Box 状态。",
    },
    "amazon.product.reviews": {
      title: "获取亚马逊商品评论",
      summary: "按 ASIN 拉取亚马逊商品热门用户评论、星级、标题与正文。",
    },
    "amazon.product.sales": {
      title: "估算亚马逊商品销量",
      summary: "按 ASIN 获取亚马逊商品的周、月、年预估销量数据。",
    },
    "amazon.product.stock": {
      title: "估算亚马逊商品库存",
      summary: "按 ASIN 查询亚马逊商品实时在库状态与预估可售库存数量。",
    },
    "amazon.product.variants": {
      title: "获取亚马逊商品变体列表",
      summary: "按 ASIN 获取同款商品的全部尺码、颜色、容量等变体 ASIN 与标签。",
    },
    "amazon.products.search": {
      title: "搜索亚马逊商品",
      summary:
        "按关键词搜索亚马逊商品列表、ASIN、价格、评分、评论数与销售徽章。",
    },
    "amazon.seller.get": {
      title: "获取亚马逊卖家档案",
      summary:
        "按卖家 ID 获取亚马逊第三方卖家名称、评分、简介、联系方式与商业注册信息。",
    },
    "apps.android.reviews": {
      title: "获取 Google Play 应用评论",
      summary: "拉取 Google Play 安卓应用的用户评论、星级与有用点赞数。",
    },
    "apps.android.search": {
      title: "搜索 Google Play 应用",
      summary:
        "在 Google Play 搜索安卓应用标题、开发者、评分、安装量级与链接。",
    },
    "apps.ios.reviews": {
      title: "获取 App Store 应用评论",
      summary: "拉取苹果 App Store iOS 应用的用户评论、星级与对应版本号。",
    },
    "apps.ios.search": {
      title: "搜索 App Store 应用",
      summary:
        "在苹果 App Store 搜索 iOS 应用标题、开发者、星级、评分数与链接。",
    },
    "bilibili.user.videos": {
      title: "获取 B 站 UP 主视频列表",
      summary: "按 UID 拉取 B 站 UP 主近期公开投稿视频、播放量、弹幕数与链接。",
    },
    "bilibili.video.comments": {
      title: "获取 B 站视频评论",
      summary: "按数字 AV 号（aid）拉取 B 站视频公开评论、作者、正文与点赞数。",
    },
    "bilibili.video.get": {
      title: "获取 B 站视频详情",
      summary:
        "按 BV 号获取 B 站视频基础信息与播放、弹幕、点赞、投币、收藏数据。",
    },
    "bilibili.videos.search": {
      title: "搜索 B 站视频",
      summary:
        "按关键词搜索 B 站公开视频，返回 BV 号、标题、UP 主、播放与弹幕数。",
    },
    "bluesky.user.posts": {
      title: "获取 Bluesky 用户动态",
      summary:
        "按账号名拉取 Bluesky 近期公开帖子文本、链接、点赞、转发与回复数。",
    },
    "bluesky.user.profile": {
      title: "获取 Bluesky 用户主页",
      summary: "获取 Bluesky 账号的 DID、昵称、简介、粉丝数与发帖数。",
    },
    "companies.enrich": {
      title: "补全公司画像",
      summary: "查询公司主营业务、员工规模与所在地区等结构化信息。",
    },
    "companies.funding.rounds": {
      title: "查询公司融资轮次",
      summary: "获取公司历次融资阶段、日期与融资金额。",
    },
    "companies.registry.search": {
      title: "检索全球企业工商与法人登记（LEI）",
      summary:
        "按企业法定名称、注册号或 LEI 编码检索 GLEIF 全球法人实体登记信息。",
    },
    "companies.search": {
      title: "搜索公司列表",
      summary: "按名称、地区、规模与关键词筛选目标公司。",
    },
    "companies.technographics": {
      title: "查询公司技术栈",
      summary: "结合招聘与网页信号推断公司使用的技术框架与 SaaS 工具。",
    },
    "creators.email.find": {
      title: "查找创作者商务邮箱",
      summary:
        "查找 Instagram、TikTok、YouTube、X 或 Facebook 创作者的公开商务邮箱与关联主页。",
    },
    "crypto.candles": {
      title: "获取加密货币 K 线历史",
      summary:
        "获取代币价格的历史 K 线数据（开盘、最高、最低、收盘、成交量）。",
    },
    "crypto.funding.rate": {
      title: "获取永续合约资金费率",
      summary: "查询指定代币 USDT 本位永续合约的当前资金费率。",
    },
    "crypto.markets": {
      title: "获取加密货币市值排行",
      summary: "按市值列出主流加密货币的价格、成交量与 24 小时涨跌幅。",
    },
    "crypto.open.interest": {
      title: "获取永续合约持仓量",
      summary: "查询指定代币 USDT 本位永续合约的未平仓合约总量。",
    },
    "crypto.price": {
      title: "查询加密货币实时价格",
      summary: "获取指定币种对目标法币或稳定币（如 BTC/USD）的最新成交价。",
    },
    "crypto.wallet.balances": {
      title: "查询链上钱包持仓",
      summary: "列出指定链上钱包持有的主要代币资产与数量。",
    },
    "docs.libraries.search": {
      title: "搜索开源库文档索引",
      summary:
        "按框架或开源库名检索 Context7 文档库 ID、代码片段数量与可信度评分。",
    },
    "docs.library.snippets": {
      title: "获取开源库最新文档与代码示例",
      summary:
        "按文档库 ID 与主题检索实时更新的 API 文档说明与可运行代码示例。",
    },
    "domain.dns.lookup": {
      title: "查询域名 DNS 记录",
      summary:
        "实时查询 A、AAAA、MX、TXT、PTR、HTTPS、TLSA、DNSKEY 等 DNS 记录。",
    },
    "domain.whois.lookup": {
      title: "查询域名注册信息（RDAP / WHOIS）",
      summary: "查询域名注册时间、到期时间、状态标记与权威 DNS 服务器。",
    },
    "douyin.creator.audience": {
      title: "获取抖音星图达人粉丝画像",
      summary:
        "获取抖音星图达人的粉丝性别、年龄、城市线级、设备品牌与兴趣分布。",
    },
    "douyin.creators.commercial": {
      title: "搜索抖音星图商业达人",
      summary:
        "搜索抖音星图商业达人及粉丝数、官方商单报价、预估播放与带货等级。",
    },
    "douyin.trending.list": {
      title: "获取抖音热门视频榜",
      summary: "获取当前抖音热门趋势视频的播放、点赞、评论数与创作者信息。",
    },
    "douyin.user.profile": {
      title: "获取抖音达人主页",
      summary: "按 sec_uid 获取公开抖音达人的昵称、简介、粉丝、获赞与作品数。",
    },
    "douyin.user.videos": {
      title: "获取抖音达人视频列表",
      summary: "拉取公开抖音达人近期发布的短视频及点赞、评论、收藏、转发数据。",
    },
    "douyin.video.comments": {
      title: "获取抖音视频评论",
      summary: "拉取抖音公开视频的评论列表、作者、文本、点赞与时间。",
    },
    "douyin.video.get": {
      title: "获取抖音视频详情",
      summary: "按视频 ID 获取公开抖音视频的元数据与互动统计。",
    },
    "douyin.videos.search": {
      title: "搜索抖音短视频",
      summary: "按关键词搜索公开抖音短视频，返回作者与互动数据。",
    },
    "economy.country.indicators": {
      title: "查询世界银行国家宏观指标",
      summary:
        "按国家/地区代码与世界银行指标编号拉取全球 GDP、人口、通胀与就业等官方年度时间序列。",
    },
    "economy.exchange.rates": {
      title: "查询央行实时外汇汇率",
      summary:
        "获取欧洲央行参考外汇实时汇率，支持指定基准币种、目标币种与换算金额。",
    },
    "economy.series.observations": {
      title: "获取宏观经济指标时间序列",
      summary:
        "按指标序列 ID（如 UNRATE、CPIAUCSL）拉取带日期的宏观经济观测值。",
    },
    "economy.series.search": {
      title: "搜索宏观经济指标",
      summary: "检索 CPI、GDP、失业率、利率等宏观经济指标及其序列 ID。",
    },
    "facebook.page.posts": {
      title: "获取 Facebook 主页动态",
      summary: "拉取 Facebook 公共主页近期帖子文本、互动、评论、分享与链接。",
    },
    "facebook.page.profile": {
      title: "获取 Facebook 主页资料",
      summary:
        "获取 Facebook 公共主页的名称、分类、简介、官网、粉丝数与点赞数。",
    },
    "facebook.posts.search": {
      title: "搜索 Facebook 公开帖子",
      summary: "按关键词搜索公开 Facebook 帖子，返回作者、正文、互动与链接。",
    },
    "flights.search": {
      title: "搜索 Google 航班与票价",
      summary:
        "按出发与到达机场三字码和日期检索 Google Flights 航班方案、航司、中转次数、飞行时长与实时票价。",
    },
    "github.trending.list": {
      title: "获取 GitHub 热门趋势仓库",
      summary: "获取当前 GitHub 热门开源仓库、Star 数、日增星数与开发语言。",
    },
    "google.autocomplete.suggest": {
      title: "获取 Google 搜索下拉联想词",
      summary: "获取输入前缀在 Google 搜索框中的自动补全建议词。",
    },
    "google.keywords.ideas": {
      title: "拓展 Google 关键词灵感",
      summary: "基于种子词生成相关 Google 搜索关键词及月均搜索量。",
    },
    "google.keywords.volume": {
      title: "查询 Google 关键词搜索量",
      summary: "查询批量关键词在 Google 上的月均搜索次数。",
    },
    "google.maps.reviews": {
      title: "获取 Google 地图商家评论",
      summary: "拉取 Google 地图商家的用户评价、星级评分与高频评价主题。",
    },
    "google.serp.maps": {
      title: "搜索 Google 地图地点",
      summary: "按查询词获取 Google 地图展示的商户与地点列表。",
    },
    "google.serp.organic": {
      title: "获取 Google 自然搜索结果",
      summary: "获取指定搜索词在 Google 中的自然排名结果列表。",
    },
    "google.trends.interest": {
      title: "查询 Google 趋势热度走势",
      summary: "追踪关键词在一段时间内的 Google 相对搜索热度（0–100）。",
    },
    "google.trends.related": {
      title: "获取 Google 趋势相关搜索词",
      summary: "发现与种子词相关的飙升词与热门相关搜索查询。",
    },
    "hackernews.stories.search": {
      title: "搜索 Hacker News 讨论",
      summary: "按关键词搜索 Hacker News 帖子与技术讨论，含得分与评论数。",
    },
    "images.search": {
      title: "搜索网页图片",
      summary: "按关键词检索全网匹配的图片结果。",
    },
    "instagram.hashtag.posts": {
      title: "按标签搜索 Instagram 帖子",
      summary:
        "拉取带指定话题标签的公开 Instagram 帖子、文案、链接与互动数据。",
    },
    "instagram.post.comments": {
      title: "获取 Instagram 帖子评论",
      summary:
        "拉取 Instagram 帖子或 Reels 的公开评论、作者、正文、点赞与时间。",
    },
    "instagram.post.get": {
      title: "获取 Instagram 帖子详情",
      summary: "按链接获取公开 Instagram 帖子或 Reels 的文案、元数据与互动数。",
    },
    "instagram.post.transcript": {
      title: "提取 Instagram Reels / 视频字幕",
      summary: "按链接提取公开 Instagram Reels 或视频帖子的口播逐字稿。",
    },
    "instagram.user.posts": {
      title: "获取 Instagram 用户帖子",
      summary: "拉取公开 Instagram 账号近期发布的帖子文案、链接与互动统计。",
    },
    "instagram.user.profile": {
      title: "获取 Instagram 账号主页",
      summary: "获取公开 Instagram 账号的昵称、简介、粉丝数与发帖数。",
    },
    "instagram.user.reels": {
      title: "获取 Instagram 用户 Reels",
      summary: "拉取创作者近期发布的 Reels 短视频及播放、点赞、评论与文案。",
    },
    "jd.products.search": {
      title: "搜索京东商品",
      summary: "搜索京东商品列表、人民币价格、店铺名、评价数与商品链接。",
    },
    "jobs.company.list": {
      title: "查询公司公开 ATS 招聘岗位",
      summary:
        "直连公司 Greenhouse 或 Lever 招聘板获取实时在招岗位、部门、地点与投递链接。",
    },
    "jobs.search": {
      title: "搜索招聘职位",
      summary: "按岗位、技能或关键词搜索在招职位、公司与工作地点。",
    },
    "kuaishou.videos.search": {
      title: "搜索快手短视频",
      summary: "按关键词搜索公开快手短视频，返回作者、播放、点赞与评论数。",
    },
    "legal.statutes.search": {
      title: "检索美国成文法与法规",
      summary: "检索美国联邦及州法典条文，返回官方引文与正文摘录。",
    },
    "linkedin.company.posts": {
      title: "获取领英公司主页动态",
      summary: "拉取领英公司主页近期发布的公开更新、正文、链接与发布时间。",
    },
    "linkedin.company.profile": {
      title: "获取领英公司主页资料",
      summary: "获取领英公司主页的名称、简介、粉丝数、官网、行业与总部位置。",
    },
    "linkedin.person.profile": {
      title: "获取领英个人档案",
      summary: "获取领英公开个人主页的姓名、所在地、简介与关注者信息。",
    },
    "linkedin.posts.search": {
      title: "搜索领英公开帖子",
      summary: "按关键词搜索公开领英动态，返回作者、正文、点赞、评论与链接。",
    },
    "news.search": {
      title: "搜索实时新闻",
      summary: "按查询词检索新闻报道，包含发布媒体与日期。",
    },
    "papers.search": {
      title: "搜索学术论文",
      summary: "按关键词检索学术论文列表、作者与被引次数。",
    },
    "people.email.find": {
      title: "查找工作邮箱",
      summary: "根据姓名与所在公司查找个人工作邮箱地址。",
    },
    "people.email.verify": {
      title: "验证邮箱可用性",
      summary: "检测指定邮箱地址是否有效且可正常收信。",
    },
    "people.enrich": {
      title: "补全联系人画像",
      summary: "查询个人职业背景与当前任职公司。",
    },
    "people.phone.find": {
      title: "查找联系电话",
      summary: "根据领英档案查找联系人电话号码。",
    },
    "people.search": {
      title: "搜索联系人",
      summary: "按职位、地区与公司筛选目标联系人。",
    },
    "pinterest.pins.search": {
      title: "搜索 Pinterest 灵感图钉",
      summary: "按关键词搜索公开 Pinterest 图钉标题、描述、跳转链接与图片。",
    },
    "prediction.markets.search": {
      title: "搜索预测市场合约",
      summary: "按主题检索预测市场事件及各结果的实时交易概率与价格。",
    },
    "products.get": {
      title: "按链接解析商品详情",
      summary: "输入商品页 URL 提取结构化标题、价格、品牌与库存状态。",
    },
    "products.search": {
      title: "搜索全网在售商品",
      summary: "按关键词检索全网电商在售商品与价格信息。",
    },
    "reddit.post.get": {
      title: "获取 Reddit 帖子与评论",
      summary: "按帖子链接拉取 Reddit 正文、得分与热门公开评论。",
    },
    "reddit.posts.search": {
      title: "搜索 Reddit 讨论帖",
      summary: "按查询词搜索公开 Reddit 讨论，含投票得分与评论数。",
    },
    "reddit.subreddit.posts": {
      title: "获取 Subreddit 版块帖子",
      summary: "拉取指定 Reddit 社区的最新或热门公开帖子、得分、评论与链接。",
    },
    "seo.backlinks.anchors": {
      title: "分析外链锚文本分布",
      summary: "查看指向域名或网页的锚文本统计、外链数量与来源域名数。",
    },
    "seo.backlinks.domains": {
      title: "获取引用来源域名列表",
      summary: "列出链接到目标域名或网页的外部网站及其链接数量。",
    },
    "seo.backlinks.list": {
      title: "获取网站外链明细",
      summary: "列出外部网站指向目标域名或页面的具体反向链接。",
    },
    "seo.backlinks.summary": {
      title: "统计网站外链概览",
      summary: "统计指向目标域名或页面的总外链数与来源域名数。",
    },
    "seo.domain.competitors": {
      title: "发现网站 SEO 竞争对手",
      summary: "找出在 Google 搜索关键词上重叠度最高的竞品域名及预估流量。",
    },
    "seo.domain.keywords": {
      title: "查询域名排名关键词",
      summary:
        "拉取域名在 Google 有排名的关键词、位次、月搜索量、CPC 与落地页。",
    },
    "seo.domain.traffic": {
      title: "估算网站搜索流量",
      summary:
        "估算域名月均自然与付费搜索流量（ETV）、等效广告价值与排名词数。",
    },
    "spotify.tracks.search": {
      title: "搜索 Spotify 曲目",
      summary: "按关键词搜索 Spotify 歌曲 ID、名称、专辑、时长与播放链接。",
    },
    "stocks.filings.search": {
      title: "检索 SEC 上市公司财报与公告",
      summary: "全文检索 SEC EDGAR 公告（10-K、10-Q、8-K、S-1 等）。",
    },
    "stocks.financials.get": {
      title: "获取上市公司结构化财务报表（XBRL）",
      summary:
        "按 SEC CIK 提取营收、净利润、总资产、总负债、现金流、EPS 与最新 XBRL 财务指标。",
    },
    "packages.get": {
      title: "获取开源软件包元数据",
      summary:
        "查询 npm、PyPI 与 Cargo 官方仓库中开源包的最新版本、许可协议、简介、代码库地址与下载量。",
    },
    "security.vulnerabilities.search": {
      title: "检索开源依赖安全漏洞（OSV）",
      summary: "按包生态、包名与可选版本号检索 OSV / GHSA / CVE 开源漏洞公告。",
    },
    "security.vulnerability.get": {
      title: "查询单条安全漏洞详情（CVE / GHSA）",
      summary:
        "通过 MITRE CVE.org 与 OSV.dev 获取指定 CVE 或 GHSA 漏洞的摘要、CVSS 评分与参考链接。",
    },
    "patents.search": {
      title: "检索全球专利",
      summary: "按技术关键词、受让人或发明人检索全球专利申请与授权公开文献。",
    },
    "ebay.products.search": {
      title: "检索 eBay 在售与已售商品",
      summary:
        "按关键词检索 eBay 在售或已成交（sold）商品，返回价格、成色、运费、销量与卖家好评率。",
    },
    "walmart.products.search": {
      title: "检索 Walmart 商品",
      summary:
        "按关键词检索 Walmart 商品目录，返回售价、评分、评价数、卖家、免邮与库存状态。",
    },
    "yelp.businesses.search": {
      title: "检索 Yelp 本地商户",
      summary:
        "按关键词与城市/地区检索 Yelp 本地商户评分、评论数、价位、类目、地址与经纬度。",
    },
    "tripadvisor.search": {
      title: "检索 Tripadvisor 酒店与景点",
      summary:
        "按关键词检索 Tripadvisor 酒店、餐厅、景点与目的地，返回评分、评价数、位置与简介。",
    },
    "trustpilot.businesses.search": {
      title: "搜索 Trustpilot 企业口碑主页",
      summary:
        "按关键词检索 Trustpilot 收录的企业域名、综合 TrustScore 评分与总评论数。",
    },
    "trustpilot.reviews.list": {
      title: "获取 Trustpilot 企业用户评论",
      summary:
        "按企业域名拉取 Trustpilot 公开用户评论、星级评分、验证状态、作者信息与发布时间。",
    },
    "prediction.markets.list": {
      title: "浏览预测市场合约行情",
      summary:
        "按状态或系列代码浏览预测市场合约的实时 Yes/No 隐含概率、成交量、未平仓量与截止时间。",
    },
    "legal.cases.search": {
      title: "检索美国法院判例",
      summary:
        "通过 CourtListener 检索美国联邦与州法院判决意见，返回案名、法院、法官、案号、引证与摘要。",
    },
    "compliance.sanctions.search": {
      title: "筛查全球制裁与合规黑名单",
      summary:
        "通过 OpenSanctions 检索个人与企业的全球制裁名单、政治敏感人物（PEP）与禁入清单。",
    },
    "government.contracts.search": {
      title: "检索美国联邦政府采购合同",
      summary:
        "通过 USASpending.gov 检索美国联邦政府采购合同、中标方、金额与发标机构。",
    },
    "ai.models.search": {
      title: "检索 AI 模型与定价",
      summary:
        "检索 Hugging Face 开源模型与 OpenRouter 托管模型目录，获取下载量、上下文窗口与每 token 定价。",
    },
    "clinical.trials.search": {
      title: "检索临床试验",
      summary:
        "按药物、适应症或申办方检索 ClinicalTrials.gov 临床试验编号、分期、招募状态与入组人数。",
    },
    "drugs.search": {
      title: "检索 FDA 药品说明书",
      summary:
        "按品牌名或通用名检索 OpenFDA 药品说明书，返回生产商、给药途径、适应症与警示信息。",
    },
    "podcasts.search": {
      title: "检索播客节目",
      summary:
        "按主题、节目名或主播检索 Apple Podcasts 播客目录，返回集数、分类与 RSS 订阅地址。",
    },
    "seo.domain.rank": {
      title: "查询全球域名综合热度排名",
      summary: "通过 Tranco 获取网站跨渠道全球访问热度排名与近期每日排名走势。",
    },
    "stocks.quote": {
      title: "查询股票实时行情",
      summary: "获取股票或 ETF 代码的最新市价与当日涨跌幅。",
    },
    "stocks.search": {
      title: "查询股票代码",
      summary: "按公司名称或代码模糊匹配上市公司股票代码。",
    },
    "taobao.products.search": {
      title: "搜索淘宝与天猫商品",
      summary: "搜索淘宝与天猫商品列表、人民币价格、店铺、发货地与销量。",
    },
    "telegram.channel.posts": {
      title: "获取 Telegram 频道消息",
      summary: "拉取公开 Telegram 频道近期消息正文、链接、浏览量与发布时间。",
    },
    "telegram.channel.profile": {
      title: "获取 Telegram 频道资料",
      summary: "获取公开 Telegram 频道名称、简介、订阅人数与认证状态。",
    },
    "threads.posts.search": {
      title: "搜索 Threads 帖子",
      summary:
        "按关键词搜索公开 Threads 帖子，返回作者、正文、点赞、回复与链接。",
    },
    "threads.user.posts": {
      title: "获取 Threads 用户帖子",
      summary: "拉取公开 Threads 账号近期帖子正文、链接、点赞、回复与时间。",
    },
    "threads.user.profile": {
      title: "获取 Threads 用户主页",
      summary: "获取公开 Threads 账号的昵称、简介、粉丝数与认证状态。",
    },
    "tiktok.shop.reviews": {
      title: "获取 TikTok Shop 商品评价",
      summary: "拉取 TikTok Shop 已购买家的真实评价、星级评分与 SKU 反馈。",
    },
    "tiktok.shop.search": {
      title: "搜索 TikTok Shop 商品",
      summary: "按关键词搜索 TikTok Shop 商品价格、卖家、销量与商品链接。",
    },
    "tiktok.user.profile": {
      title: "获取 TikTok 账号主页",
      summary: "获取公开 TikTok 账号的昵称、简介、粉丝、获赞与视频数量。",
    },
    "tiktok.user.videos": {
      title: "获取 TikTok 账号视频",
      summary: "拉取公开 TikTok 账号发布的视频及互动统计。",
    },
    "tiktok.users.search": {
      title: "搜索 TikTok 创作者",
      summary: "按关键词搜索公开 TikTok 账号的用户名、昵称与粉丝数。",
    },
    "tiktok.video.comments": {
      title: "获取 TikTok 视频评论",
      summary: "拉取公开 TikTok 视频评论、作者、内容、点赞与回复数。",
    },
    "tiktok.video.get": {
      title: "获取 TikTok 视频详情",
      summary:
        "按视频 ID 获取公开 TikTok 视频元数据与播放、点赞、评论、收藏、分享数。",
    },
    "tiktok.video.transcript": {
      title: "提取 TikTok 视频字幕",
      summary: "按视频链接提取公开 TikTok 视频的口播逐字稿与时间轴分段。",
    },
    "tiktok.videos.search": {
      title: "搜索 TikTok 视频",
      summary: "按关键词搜索公开 TikTok 视频与互动统计。",
    },
    "weather.current": {
      title: "查询实时天气",
      summary: "获取指定地点的当前温度、湿度与风速。",
    },
    "weather.history": {
      title: "查询历史天气",
      summary: "获取指定地点在日期范围内的每日最高最低温度与降水量。",
    },
    "web.page.lighthouse": {
      title: "运行网页 Lighthouse 体检",
      summary:
        "对网页执行实时 Google Lighthouse 审计，获取性能、SEO、无障碍与最佳实践评分（0–100）。",
    },
    "web.page.read": {
      title: "抓取并读取网页正文",
      summary: "将目标网页提取为干净的纯文本或 Markdown 内容。",
    },
    "web.search": {
      title: "全网网页搜索",
      summary: "搜索全网网页并返回最匹配查询意图的结果。",
    },
    "web.site.urls": {
      title: "枚举网站页面链接",
      summary: "列出目标网站的所有页面 URL 列表（不抓取正文）。",
    },
    "wechat.account.get": {
      title: "查询微信公众号资料",
      summary: "按名称查询微信公众号的微信号、biz ID、类型、简介与头像。",
    },
    "weibo.posts.search": {
      title: "搜索微博帖子",
      summary: "按关键词搜索公开微博，返回作者、正文、点赞、评论与转发数。",
    },
    "weibo.trending.list": {
      title: "获取微博实时热搜榜",
      summary: "获取实时微博热搜榜单话题标题与热度值。",
    },
    "wikipedia.article.summary": {
      title: "获取维基百科词条摘要",
      summary:
        "按词条标题获取英文维基百科结构化摘要、简短说明、Wikidata QID 与规范链接。",
    },
    "wikipedia.articles.search": {
      title: "搜索维基百科词条",
      summary:
        "检索英文维基百科词条并返回标题、页面键、简短说明、正文摘录与链接。",
    },
    "x.tweet.get": {
      title: "获取 X 推文详情",
      summary:
        "按推文 ID 获取 X 帖子的完整正文、作者与点赞、转发、回复、浏览数。",
    },
    "x.tweet.replies": {
      title: "获取 X 推文回复列表",
      summary: "按推文 ID 拉取公开回复与会话串内容。",
    },
    "x.tweets.search": {
      title: "搜索 X (Twitter) 推文",
      summary: "按查询条件搜索 X 平台上的公开推文。",
    },
    "x.user.profile": {
      title: "获取 X 账号主页",
      summary: "获取公开 X 账号的名称、简介、粉丝数与发帖统计。",
    },
    "x.user.tweets": {
      title: "获取 X 账号推文列表",
      summary: "拉取指定 X 账号近期发布的公开推文。",
    },
    "xiaohongshu.creator.audience": {
      title: "获取小红书蒲公英粉丝画像",
      summary: "获取小红书蒲公英达人的粉丝性别占比、年龄段与核心兴趣分类。",
    },
    "xiaohongshu.creator.commercial": {
      title: "获取小红书蒲公英达人报价",
      summary:
        "获取小红书达人的蒲公英官方图文与视频商单报价、粉丝数与商业数据。",
    },
    "xiaohongshu.creators.commercial": {
      title: "搜索小红书蒲公英商业达人",
      summary: "搜索小红书蒲公英商业合作达人及官方图文、视频报价。",
    },
    "xiaohongshu.note.comments": {
      title: "获取小红书笔记评论",
      summary: "拉取公开小红书笔记的评论作者、内容、点赞与回复数。",
    },
    "xiaohongshu.note.get": {
      title: "获取小红书笔记详情",
      summary: "获取小红书笔记完整文案、作者及点赞、收藏、评论、分享统计。",
    },
    "xiaohongshu.notes.search": {
      title: "搜索小红书笔记",
      summary: "按关键词搜索小红书笔记，返回标题、博主、点赞、收藏与评论数。",
    },
    "xiaohongshu.user.notes": {
      title: "获取小红书博主笔记列表",
      summary: "拉取小红书博主近期公开笔记标题、点赞数与链接。",
    },
    "xiaohongshu.user.profile": {
      title: "获取小红书博主主页",
      summary: "获取公开小红书博主的昵称、简介、粉丝数与获赞收藏总数。",
    },
    "xiaohongshu.users.search": {
      title: "搜索小红书博主",
      summary: "按关键词搜索公开小红书账号，返回 ID、昵称与粉丝概况。",
    },
    "youtube.channel.profile": {
      title: "获取 YouTube 频道资料",
      summary: "获取公开 YouTube 频道的名称、订阅数、总播放量与视频数。",
    },
    "youtube.channel.videos": {
      title: "获取 YouTube 频道视频列表",
      summary: "按频道 ID 拉取近期上传视频的标题、播放量与链接。",
    },
    "youtube.video.comments": {
      title: "获取 YouTube 视频评论",
      summary: "拉取 YouTube 视频热门公开评论、作者、正文、点赞与回复数。",
    },
    "youtube.video.get": {
      title: "获取 YouTube 视频详情",
      summary:
        "获取公开 YouTube 视频的元数据及播放、点赞、评论、时长与频道信息。",
    },
    "youtube.video.transcript": {
      title: "提取 YouTube 视频字幕",
      summary: "将 YouTube 视频的口播字幕提取为纯文本逐字稿。",
    },
    "youtube.videos.search": {
      title: "搜索 YouTube 视频",
      summary: "按关键词搜索 YouTube 视频，返回频道名称与播放量。",
    },
    "zhihu.content.search": {
      title: "搜索知乎问答与文章",
      summary: "按关键词搜索公开知乎回答与专栏文章，含标题、摘要与赞同数。",
    },
    "zhihu.trending.list": {
      title: "获取知乎实时热榜",
      summary: "获取实时知乎热榜问题、回答数、关注数与热度分值。",
    },
    "zhihu.user.profile": {
      title: "获取知乎用户主页",
      summary: "获取公开知乎用户的昵称、简介、粉丝数、回答数与文章数。",
    },
  };

export const PROVIDERS_ZH: Readonly<Record<string, LocalizedCatalogEntry>> = {
  ahrefs: {
    title: "Ahrefs",
    summary:
      "SEO 数据平台：外链、来源域名、自然关键词与流量、关键词调研、排名追踪、站点审计与 AI 搜索提及。",
  },
  airtable: {
    title: "Airtable",
    summary:
      "团队 Airtable 数据库：查看 Base 与表结构、按公式筛选记录、批量新增与更新数据行及评论。",
  },
  alchemy: {
    title: "Alchemy",
    summary:
      "多链钱包代币、NFT、转账与价格数据，覆盖 Ethereum、Base、Arbitrum、Optimism、Polygon 与 BNB 节点。",
  },
  apify: {
    title: "Apify",
    summary: "在云端运行 Apify Store 爬虫（Actors）并读取抓取结果。",
  },
  apollo: {
    title: "Apollo",
    summary: "B2B 联系人与公司检索及资料补全。",
  },
  "artificial-analysis": {
    title: "Artificial Analysis",
    summary:
      "独立 AI 模型基准评测、价格与速度对比，以及图像、视频、语音与音乐模型竞技场榜单。",
  },
  asana: {
    title: "Asana",
    summary:
      "团队 Asana 项目协作：任务、项目、分组、项目集、目标、自定义字段、评论与成员。",
  },
  atlassian: {
    title: "Atlassian",
    summary:
      "团队 Atlassian Cloud：Jira 工单、JQL 搜索、项目与工作流，以及 Confluence 空间、页面、评论与标签。",
  },
  attio: {
    title: "Attio",
    summary:
      "团队 Attio CRM：联系人、公司与商机记录、列表条目、备注、任务、会议与自定义属性。",
  },
  axiom: {
    title: "Axiom",
    summary:
      "团队 Axiom 日志与可观测性：数据集与字段、监控器、仪表盘、标注、视图与成员权限。",
  },
  beehiiv: {
    title: "beehiiv",
    summary:
      "团队 beehiiv Newsletter：文章、订阅者、标签与分群、自动化、投票、推荐计划与广告报表。",
  },
  binance: {
    title: "Binance（币安）",
    summary:
      "免密钥读取币安行情、盘口与 K 线；配置自有密钥后可访问账户交易、钱包与理财。",
  },
  birdeye: {
    title: "Birdeye",
    summary:
      "Solana 及 20+ 条公链的链上代币、交易对与钱包数据：价格、K 线、流动性、成交、持仓与盈亏。",
  },
  braze: {
    title: "Braze",
    summary:
      "团队 Braze 营销报表：活动、Canvas 画布、分群、内容模块、模板、事件与消息送达分析。",
  },
  "bright-data": {
    title: "Bright Data",
    summary:
      "覆盖领英、Instagram、TikTok、亚马逊等 1,000+ 站点的预置爬虫与反封锁网页抓取。",
  },
  browserbase: {
    title: "Browserbase",
    summary:
      "团队 Browserbase 云端无头浏览器：创建与释放 Playwright/CDP 会话、实时调试链接、CDP 日志、会话回放与持久化上下文。",
  },
  calcom: {
    title: "Cal.com",
    summary:
      "团队 Cal.com 日程预约：预约查询与改期取消、活动类型、可用时段、排班、日历与组织成员。",
  },
  calendly: {
    title: "Calendly",
    summary:
      "团队 Calendly 预约系统：活动类型、已预约日程与受邀人、可用时间、联系人与活动日志。",
  },
  canopyapi: {
    title: "Canopy API",
    summary:
      "无订阅纯按次计费的 Amazon 实时商品详情、搜索、卖家报价、热销榜、促销与销量/库存估算。",
  },
  channel3: {
    title: "Channel3",
    summary:
      "全网电商商品目录：支持文字或以图搜商品、价格与优惠、品牌、评价与降价提醒。",
  },
  circleci: {
    title: "CircleCI",
    summary:
      "团队 CircleCI 持续集成：流水线、工作流与任务（触发、重跑、取消、审批）、定时任务与不稳定测试分析。",
  },
  clickup: {
    title: "ClickUp",
    summary:
      "团队 ClickUp 协作：空间、文件夹、列表、任务与评论、清单、工时追踪、目标、视图与成员。",
  },
  cloro: {
    title: "cloro",
    summary:
      "按国家监测 ChatGPT、Gemini、Google AI Mode 与 Google 搜索的回答、引用来源、品牌与广告。",
  },
  cloudflare: {
    title: "Cloudflare",
    summary:
      "团队 Cloudflare 账户：域名与 DNS、缓存规则、Workers、Pages、R2、D1、KV、Queues 与隧道。",
  },
  "cloudflare-dns": {
    title: "Cloudflare DNS",
    summary: "通过 1.1.1.1 免密钥实时查询任意域名的 DNS 记录。",
  },
  coingecko: {
    title: "CoinGecko",
    summary:
      "加密货币价格、市场行情、交易所、NFT 及链上 DEX 池子、代币与钱包数据。",
  },
  contactout: {
    title: "ContactOut",
    summary:
      "职场联系人数据：工作与个人邮箱、手机号、个人与公司画像补全及邮箱验证。",
  },
  "context-dev": {
    title: "Context.dev",
    summary:
      "网页抓取、爬取与搜索，返回带引用的答案，并按域名解析品牌、公司与人员信息。",
  },
  context7: {
    title: "Context7",
    summary:
      "面向 AI 编程 Agent 的开源框架与软件库文档检索及版本准确的代码示例索引。",
  },
  crunchbase: {
    title: "Crunchbase",
    summary: "全球创业公司、融资轮次、投资机构、创始人与并购数据及检索。",
  },
  customerio: {
    title: "Customer.io",
    summary:
      "团队 Customer.io 应用接口：营销活动、广播指标、事务消息、客户分群与通讯。",
  },
  datadog: {
    title: "Datadog",
    summary:
      "团队 Datadog 可观测平台：告警监控、仪表盘、指标、日志、事件、维护窗口、SLO、拨测与值班。",
  },
  dataforseo: {
    title: "DataForSEO",
    summary:
      "SEO 全栈数据：搜索结果、关键词搜索量、外链、页面审计、域名流量、AI 搜索、电商与应用商店。",
  },
  defillama: {
    title: "DefiLlama",
    summary:
      "免密钥读取 DeFi TVL、稳定币、币价与交易量；配置 Pro 密钥可查解锁、黑客事件、跨链桥与 ETF。",
  },
  devto: {
    title: "DEV",
    summary:
      "DEV（Forem）开发者社区账号：文章、评论、点赞互动、标签、组织、数据统计与活动列表。",
  },
  digitalocean: {
    title: "DigitalOcean",
    summary:
      "团队 DigitalOcean 云资源：Droplets 云主机、托管数据库、Kubernetes、App Platform、负载均衡、域名与防火墙。",
  },
  discord: {
    title: "Discord",
    summary:
      "团队 Discord 机器人：服务器、频道与子区、消息互动、成员、角色、封禁、邀请与日程活动。",
  },
  docusign: {
    title: "Docusign",
    summary:
      "团队 Docusign 电子签约：信封、文档、签署方与字段、模板、文件夹、品牌与 PowerForms。",
  },
  doppler: {
    title: "Doppler",
    summary:
      "团队 Doppler 密钥管理元数据（不含明文密钥）：项目、环境、配置、变更请求、集成与审计日志。",
  },
  dune: {
    title: "Dune",
    summary: "数十条公链的链上 SQL 数据表：执行查询并读取链上分析结果。",
  },
  exa: {
    title: "Exa",
    summary: "面向 AI 的语义网页搜索与高质量网页正文抓取。",
  },
  figma: {
    title: "Figma",
    summary:
      "团队 Figma 设计协作：文件与节点、版本、评论、导出图片、组件与样式、变量与研发资源。",
  },
  findymail: {
    title: "Findymail",
    summary: "按姓名与公司精准查找并验证职场工作邮箱。",
  },
  feishu: {
    title: "飞书",
    summary:
      "团队飞书协同工作区：群聊与消息收发、云文档读写与知识库、多维表格、日历日程与通讯录查询。",
  },
  firecrawl: {
    title: "Firecrawl",
    summary: "将网页抓取为干净的 Markdown 并支持全网搜索。",
  },
  fly: {
    title: "Fly.io",
    summary: "团队 Fly.io 云应用管理：Apps、Machines、数据卷与 Postgres 集群。",
  },
  frankfurter: {
    title: "Frankfurter（欧洲央行汇率）",
    summary:
      "免费免认证欧洲央行外汇参考汇率接口：实时汇率、历史区间汇率与 ISO 4217 货币列表。",
  },
  fred: {
    title: "FRED",
    summary:
      "圣路易斯联储美国与全球宏观经济数据库：利率、通胀、就业、货币供应与产出指标。",
  },
  front: {
    title: "Front",
    summary:
      "团队 Front 客服与共享收件箱：会话与消息、回复草稿、渠道、联系人、标签、成员与报表。",
  },
  fundable: {
    title: "Fundable",
    summary:
      "创投融资数据：初创公司、融资轮次、投资机构以及背后的创始人与合伙人。",
  },
  github: {
    title: "GitHub",
    summary:
      "团队 GitHub 代码仓库：PR、Issues、Actions 工作流、发行版、安全告警、软件包与组织管理。",
  },
  gitlab: {
    title: "GitLab",
    summary:
      "团队 GitLab.com：项目、仓库、合并请求、工单、CI/CD 流水线、环境、发行版与成员。",
  },
  gmail: {
    title: "Gmail",
    summary:
      "成员的 Gmail 邮箱：搜索与阅读邮件和会话、管理标签、创建草稿、发送回复与移入回收站。",
  },
  "google-ads": {
    title: "Google Ads",
    summary:
      "团队 Google Ads 广告账户：广告系列、广告组、广告、关键词，按查询语句获取花费与效果，并提供关键词研究。",
  },
  "google-analytics": {
    title: "Google Analytics",
    summary:
      "团队网站与应用的 GA4 流量报告：来源、页面、转化与实时数据，以及账号、媒体资源和数据流。",
  },
  "google-bigquery": {
    title: "Google BigQuery",
    summary:
      "团队 BigQuery 数据仓库：浏览项目、数据集、表结构与样本行，并执行带扫描上限保护的只读 SQL 分析查询。",
  },
  "google-calendar": {
    title: "Google 日历",
    summary:
      "成员的 Google 日历：查看日程、查询空闲时间，并创建、修改与取消日程。",
  },
  "google-docs": {
    title: "Google 文档",
    summary: "成员的 Google 文档：读取文档的文字与结构，创建文档并编辑内容。",
  },
  "google-drive": {
    title: "Google 云端硬盘",
    summary:
      "成员的 Google 云端硬盘与共享云端硬盘：检索文件与目录、读取元数据、创建文件夹、复制模板、管理共享权限与评论。",
  },
  "google-search-console": {
    title: "Google Search Console",
    summary:
      "查看团队自有站点在 Google 搜索中的表现、站点属性与 Sitemap 状态。",
  },
  "google-sheets": {
    title: "Google 表格",
    summary:
      "成员的 Google 表格：读写单元格区域的值、追加行，并调整工作表与格式。",
  },
  "google-tag-manager": {
    title: "Google Tag Manager",
    summary:
      "团队 Tag Manager 容器：查看代码、触发器、变量、版本与环境，用于排查埋点配置。",
  },
  growthbook: {
    title: "GrowthBook",
    summary:
      "团队 GrowthBook 实验平台：功能开关与规则、A/B 实验与结果、指标、数据源与项目成员。",
  },
  "hacker-news": {
    title: "Hacker News",
    summary: "免密钥实时读取 Hacker News 帖子、评论与用户信息。",
  },
  helius: {
    title: "Helius",
    summary: "Solana RPC、NFT 与代币资产（DAS）、钱包余额历史与交易解码。",
  },
  hetzner: {
    title: "Hetzner Cloud",
    summary:
      "团队 Hetzner Cloud 云基础设施：服务器、存储卷、私有网络、防火墙、负载均衡、IP 与证书。",
  },
  honeycomb: {
    title: "Honeycomb",
    summary:
      "团队 Honeycomb 可观测性：数据集、查询结果、触发器、SLO 告警、看板、标记与字段。",
  },
  hubspot: {
    title: "HubSpot",
    summary:
      "团队 HubSpot CRM：联系人、公司、商机、工单、备注、任务、销售漏斗、列表与营销邮件。",
  },
  hunter: {
    title: "Hunter",
    summary: "按域名或姓名查找并验证公司职场邮箱。",
  },
  incidentio: {
    title: "incident.io",
    summary:
      "团队 incident.io 事故响应：故障事件与更新、复盘跟进、告警路由、值班排班与状态页。",
  },
  infisical: {
    title: "Infisical",
    summary:
      "团队 Infisical 密钥组织结构：项目、环境、目录、用户与分组、机器身份、角色与审计日志。",
  },
  instantly: {
    title: "Instantly",
    summary:
      "团队 Instantly 外呼邮件：营销活动、线索、发件箱与预热、收发回复、分析统计与标签。",
  },
  intercom: {
    title: "Intercom",
    summary:
      "团队 Intercom 客户沟通：联系人与公司、会话与工单、帮助文章、消息推送、标签与分群。",
  },
  iqair: {
    title: "IQAir",
    summary: "全球城市与监测站的实时空气质量指数、主要污染物、天气与城市排名。",
  },
  "jina-reader": {
    title: "Jina Reader",
    summary:
      "使用 Jina 密钥将任意网页转为干净 Markdown，并支持搜索、向量化与重排。",
  },
  justoneapi: {
    title: "Just One API",
    summary:
      "淘宝、天猫、京东、1688 的商品店铺与评价，以及抖音、小红书、微博等平台内容与达人数据。",
  },
  keenable: {
    title: "Keenable",
    summary:
      "基于自有索引的 Agent 专用网页搜索与抓取，提供可引用结果与 Markdown 页面。",
  },
  kit: {
    title: "Kit",
    summary:
      "创作者 Kit 邮件平台：订阅者、标签、表单、自动化序列、群发统计、模板与订单。",
  },
  klaviyo: {
    title: "Klaviyo",
    summary:
      "团队 Klaviyo 营销自动化账户：客户档案、订阅列表、动态分群、邮件与短信活动、自动化流程、指标事件与模板。",
  },
  langfuse: {
    title: "Langfuse",
    summary:
      "团队 Langfuse LLM 可观测性：链路追踪、观测记录、评分、Prompt 版本、数据集与评估器。",
  },
  lark: {
    title: "Lark",
    summary:
      "团队国际版 Lark 协同工作区：群聊与消息收发、云文档读写与知识库、多维表格、日历日程与通讯录查询。",
  },
  launchdarkly: {
    title: "LaunchDarkly",
    summary:
      "团队 LaunchDarkly 特性管理：功能开关与定向规则、分群、实验、指标、审批与审计日志。",
  },
  lemlist: {
    title: "lemlist",
    summary:
      "团队 lemlist 销售外联：外联活动与统计、线索、联系人与公司、补全、通话与收件箱动态。",
  },
  linear: {
    title: "Linear",
    summary:
      "团队 Linear 研发项目管理：工单、评论、项目、迭代周期、计划、文档、客户需求与发布。",
  },
  linode: {
    title: "Linode",
    summary:
      "团队 Linode 云资源：主机实例、存储卷、NodeBalancer、防火墙、DNS 域名、VPC、数据库与 K8s 集群。",
  },
  loops: {
    title: "Loops",
    summary:
      "团队 Loops SaaS 邮件：联系人属性、分群、邮件列表、活动、事务邮件、事件与退订管理。",
  },
  mailchimp: {
    title: "Mailchimp",
    summary:
      "团队 Mailchimp 邮件营销：受众与成员、活动报表、模板、自动化、分群、标签与落地页。",
  },
  mercury: {
    title: "Mercury",
    summary:
      "企业 Mercury 银行账户：账户、对账单、流水、转账、收款人、企业卡、预算、发票与报销。",
  },
  "meta-ads": {
    title: "Meta 广告",
    summary:
      "团队 Meta Ads（Facebook 与 Instagram）广告投放账号：账户与投放数据洞察、广告系列/广告组/广告状态与预算调控、素材与受众管理。",
  },
  microsoft365: {
    title: "Microsoft 365",
    summary:
      "通过 Microsoft Graph 访问 Outlook 邮件与日历、联系人、OneDrive/SharePoint 文件、To Do、Planner 与 Teams 聊天。",
  },
  mixpanel: {
    title: "Mixpanel",
    summary:
      "团队 Mixpanel 产品分析：洞察、漏斗与留存查询、用户分群、事件注释、实验与数据字典。",
  },
  neon: {
    title: "Neon",
    summary:
      "团队 Neon Postgres 数据库：项目、分支、数据库、计算节点、快照备份、用量与组织成员。",
  },
  netlify: {
    title: "Netlify",
    summary:
      "团队 Netlify 托管平台：站点、部署与回滚、DNS 解析、表单提交、A/B 流量切分、域名与成员。",
  },
  notion: {
    title: "Notion",
    summary:
      "团队 Notion 工作空间：页面、数据库与数据源、内容块、评论、视图、文件与会议纪要。",
  },
  octen: {
    title: "Octen",
    summary:
      "面向 Agent 的多模态搜索引擎：网页、新闻、地点、图片与视频搜索、页面提取、向量与问答。",
  },
  okx: {
    title: "OKX（欧易）",
    summary:
      "免密钥读取 OKX 行情、盘口、K 线与资金费率；配置自有密钥后可访问账户交易、资金与理财。",
  },
  "openai-admin": {
    title: "OpenAI Admin",
    summary:
      "团队 OpenAI 组织管理：API 用量与费用、项目、速率与消费限额、成员邀请、角色与服务账号。",
  },
  openalex: {
    title: "OpenAlex",
    summary: "开放学术研究图谱：论文文献、作者、研究机构与引用关系。",
  },
  "open-meteo": {
    title: "Open-Meteo",
    summary: "免密钥查询全球任意地点的实时天气预报与历史气象数据。",
  },
  paddle: {
    title: "Paddle",
    summary:
      "团队 Paddle 计费系统：客户、商品与定价、折扣、交易、订阅、调账、报表与收入指标。",
  },
  pagerduty: {
    title: "PagerDuty",
    summary:
      "团队 PagerDuty 告警值班：事故响应、服务目录、值班排班、升级策略、状态页与维护窗口。",
  },
  pandadoc: {
    title: "PandaDoc",
    summary:
      "团队 PandaDoc 文档签署：合同文档与模板、收件人与字段、发送状态、内容库与联系人。",
  },
  parallel: {
    title: "Parallel",
    summary:
      "面向 Agent 的网页研究引擎：搜索、页面提取、带引用问答、深度研究任务、实体列表与监测。",
  },
  partnerstack: {
    title: "PartnerStack",
    summary:
      "企业 PartnerStack 合作伙伴计划：渠道合作、申请审核、客户与商机、佣金结算与销售周期。",
  },
  dingtalk: {
    title: "钉钉",
    summary:
      "团队钉钉协同空间：群聊与单聊机器人消息、通讯录、日历日程、待办任务与钉钉知识库文档。",
  },
  paypal: {
    title: "PayPal",
    summary:
      "团队 PayPal 商户账户：交易流水与余额对账、结账订单、收款捕获与退款、发票、争议处理与订阅计划。",
  },
  "tiktok-ads": {
    title: "TikTok Ads",
    summary:
      "团队 TikTok 广告投放账号：花费与转化报表、广告系列、广告组与广告预算状态调控、自定义受众与视频素材。",
  },
  wecom: {
    title: "企业微信",
    summary:
      "团队企业微信协同空间：应用与群聊消息、部门与成员通讯录、日程、OA 审批记录与企业微信文档。",
  },
  "people-data-labs": {
    title: "People Data Labs",
    summary:
      "覆盖 30 亿+ 个人与 2,000 万+ 公司的商业数据库：画像补全、身份匹配与检索。",
  },
  pinterest: {
    title: "Pinterest",
    summary:
      "团队 Pinterest：图钉与画板、账号分析、商品目录、搜索，以及广告系列、广告组与投放报表。",
  },
  pipedrive: {
    title: "Pipedrive",
    summary:
      "团队 Pipedrive CRM：商机、联系人、组织、线索、跟进活动、备注、商品、漏斗与自定义字段。",
  },
  planetscale: {
    title: "PlanetScale",
    summary:
      "团队 PlanetScale 数据库：数据库与分支、变更部署请求、备份、查询洞察、工作流与成员。",
  },
  polar: {
    title: "Polar",
    summary:
      "团队 Polar 商业化计费：商品、客户、订单、订阅、退款、结账、权益、计量器与收入指标。",
  },
  polymarket: {
    title: "Polymarket",
    summary:
      "免密钥读取预测市场赔率、盘口、钱包与排行榜；配置自有密钥后可管理账户订单。",
  },
  "polymarket-perps": {
    title: "Polymarket 永续合约",
    summary: "免密钥读取 Polymarket 永续合约价格、订单簿与资金费率。",
  },
  posthog: {
    title: "PostHog",
    summary:
      "团队 PostHog 产品分析：洞察分析、事件 SQL 查询、用户档案、功能开关、实验、问卷、录屏与错误追踪。",
  },
  postiz: {
    title: "Postiz",
    summary:
      "团队 Postiz Cloud 社媒排期：已绑定社交渠道、定时发布与状态、数据报表、媒体库与剪辑任务。",
  },
  postmark: {
    title: "Postmark",
    summary:
      "团队 Postmark 邮件服务：事务发信与模板、消息详情、退信、送达与打开点击统计及入站规则。",
  },
  pulumi: {
    title: "Pulumi Cloud",
    summary:
      "团队 Pulumi Cloud 基础设施即代码：堆栈、更新部署、ESC 环境、策略包、资源洞察与审计日志。",
  },
  quickbooks: {
    title: "QuickBooks Online",
    summary:
      "团队 QuickBooks Online 财务账簿：SQL 实体查询、客户与供应商、应收发票与应付账单、收款记录、会计科目与三大财务报表。",
  },
  railway: {
    title: "Railway",
    summary:
      "团队 Railway 云部署：项目、服务、环境、部署记录、自定义域名与存储卷。",
  },
  ramp: {
    title: "Ramp",
    summary:
      "团队 Ramp 企业费控：交易流水、企业卡、成员、报销、账单、预算项目、票据与审批。",
  },
  rainforestapi: {
    title: "Rainforest API",
    summary:
      "Amazon 全球站点实时商品详情、搜索、卖家报价、热销榜、促销、评论、库存估算与类目数据。",
  },
  rdap: {
    title: "RDAP",
    summary: "查询域名注册商与到期时间，以及 IP 地址或自治系统（AS）归属。",
  },
  redditads: {
    title: "Reddit Ads",
    summary:
      "团队 Reddit 广告投放：广告系列、广告组与创意、报表、受众、像素转化事件与定向选项。",
  },
  render: {
    title: "Render",
    summary:
      "团队 Render 云平台：服务、部署、自定义域名、Postgres 与 Key Value、磁盘、定时任务与环境。",
  },
  resend: {
    title: "Resend",
    summary:
      "团队 Resend 开发者邮件：发信、投递状态、域名验证、群发广播、联系人、自动化与模板。",
  },
  "reverse-contact": {
    title: "Reverse Contact",
    summary:
      "联系人与公司情报：档案补全、属性或自然语言检索，以及工作邮箱与电话查找。",
  },
  salesforce: {
    title: "Salesforce",
    summary:
      "团队 Salesforce CRM：SOQL/SOSL 检索、对象结构探查，以及客户、线索、商机、任务与客服工单管理。",
  },
  scrapecreators: {
    title: "Scrape Creators",
    summary:
      "TikTok、Instagram、YouTube 等 30+ 社交平台的公开主页、帖子、视频、评论与广告数据。",
  },
  search1api: {
    title: "Search1API",
    summary:
      "面向 Agent 的网页访问接口：多引擎搜索、新闻、地图地点、网页抓取、爬取、截图与提取。",
  },
  "sec-edgar": {
    title: "SEC EDGAR",
    summary: "美国上市公司法定披露文件：财报、公告与财务报表数据。",
  },
  gleif: {
    title: "GLEIF",
    summary:
      "全球法人机构识别编码（LEI）官方公开登记库：企业法定名称、司法辖区、注册号与实体状态。",
  },
  greenhouse: {
    title: "Greenhouse 招聘板",
    summary:
      "Greenhouse ATS 公开招聘板：实时在招岗位、部门、地点与直达申请链接。",
  },
  lever: {
    title: "Lever 招聘板",
    summary:
      "Lever ATS 公开招聘板：实时在招岗位、团队、地点、办公方式与申请链接。",
  },
  "npm-registry": {
    title: "npm Registry",
    summary:
      "JavaScript / TypeScript 官方包仓库：最新版本、许可协议、仓库链接与依赖清单。",
  },
  pypi: {
    title: "PyPI",
    summary:
      "Python 官方软件仓库：包版本、简介、许可协议、Python 兼容性与源码地址。",
  },
  "crates-io": {
    title: "crates.io",
    summary: "Rust 官方 Crate 仓库：最新稳定版本、下载量、许可协议与源码地址。",
  },
  osv: {
    title: "OSV.dev",
    summary:
      "Google 开源漏洞数据库：覆盖 npm、PyPI、crates.io、Go、Maven、GHSA 与 CVE 漏洞。",
  },
  "cve-org": {
    title: "CVE.org（MITRE）",
    summary:
      "MITRE 官方 CVE v5 漏洞库：权威漏洞描述、CVSS 评分、严重级别与公告引用。",
  },
  usaspending: {
    title: "USASpending.gov",
    summary: "美国联邦政府采购合同、拨款与公共支出官方公开数据库。",
  },
  "federal-register": {
    title: "Federal Register（美国联邦公报）",
    summary: "美国联邦政府官方日刊：联邦法规、制裁规则、行政令与监管机构公告。",
  },
  ecfr: {
    title: "eCFR（美国联邦法典）",
    summary:
      "美国联邦行政法规汇编官方电子库：覆盖全部 50 卷联邦法规条款全文检索。",
  },
  huggingface: {
    title: "Hugging Face Hub",
    summary: "开源 AI 模型仓库：按名称、任务类型、下载量与点赞数检索模型。",
  },
  openrouter: {
    title: "OpenRouter 模型目录",
    summary:
      "托管 AI 模型目录：汇总主流闭源与开源模型的上下文长度与精确 token 定价。",
  },
  clinicaltrials: {
    title: "ClinicalTrials.gov",
    summary:
      "美国 NIH 官方临床试验注册库：试验编号、分期、状态、申办方与适应症。",
  },
  openfda: {
    title: "OpenFDA",
    summary:
      "美国 FDA 药品官方公开库：药品品牌名、通用名、生产商、适应症与警示信息。",
  },
  "apple-podcasts": {
    title: "Apple Podcasts",
    summary:
      "Apple 播客官方目录：按关键词检索播客节目、主播、集数与 RSS 订阅源。",
  },
  tranco: {
    title: "Tranco",
    summary: "学术级全球网站跨渠道综合访问热度排名与历史趋势。",
  },
  ashby: {
    title: "Ashby 招聘板",
    summary:
      "Ashby ATS 公开招聘板：实时在招岗位、部门、远程状态、雇佣类型与直达申请链接。",
  },
  wikipedia: {
    title: "维基百科",
    summary:
      "英文维基百科 Wikimedia REST 接口：词条搜索、结构化纯文本摘要与 Wikidata QID。",
  },
  workable: {
    title: "Workable 招聘板",
    summary:
      "Workable ATS 公开招聘板：实时在招岗位、部门、城市国家与直达申请链接。",
  },
  "world-bank": {
    title: "世界银行开放数据",
    summary:
      "世界银行官方宏观经济与发展指标库：覆盖 200+ 国家与地区的 GDP、人口、通胀及贸易时间序列。",
  },
  europepmc: {
    title: "Europe PMC (PubMed)",
    summary:
      "EMBL-EBI 公开生物医药文献库（覆盖 PubMed 与 PMC）：论文标题、PMID/DOI、作者、摘要与被引数。",
  },
  kalshi: {
    title: "Kalshi 预测市场",
    summary:
      "美国受监管的预测市场交易所公开行情：实时合约 Yes/No 价格、成交量、未平仓量与结算时间。",
  },
  crossref: {
    title: "Crossref DOI 文献库",
    summary:
      "官方 DOI 注册机构全学科论文库（1.5 亿+ 文献）：标题、DOI 链接、作者、出版年份与被引次数。",
  },
  courtlistener: {
    title: "CourtListener 美国判例库",
    summary:
      "Free Law Project 公益美国联邦与州法院判决意见库：案名、法院、法官、案号、引证数与文本节选。",
  },
  opensanctions: {
    title: "OpenSanctions 全球制裁库",
    summary: "全球制裁名单、政治敏感人物（PEP）与合规禁入实体统一检索接口。",
  },
  prospeo: {
    title: "Prospeo",
    summary: "B2B 联系人档案丰富与已验证企业邮箱发现接口。",
  },
  fullenrich: {
    title: "FullEnrich",
    summary: "聚合 15+ 上游数据源的异步瀑布流企业邮箱与联系方式发现接口。",
  },
  bounceban: {
    title: "BounceBan",
    summary:
      "专攻 Catch-all（全收企业域名）深度判别的高准确率 B2B 邮箱验证接口。",
  },
  sendgrid: {
    title: "SendGrid",
    summary:
      "团队 SendGrid 邮件平台：发信、营销联系人与列表、单次群发、模板、退订列表与投递统计。",
  },
  sentry: {
    title: "Sentry",
    summary:
      "团队 Sentry 错误监控：异常与事件、版本发布、项目与团队、告警、定时任务监控、录屏与看板。",
  },
  serpapi: {
    title: "SerpApi",
    summary: "将 Google 等搜索引擎结果解析为结构化 JSON。",
  },
  serper: {
    title: "Serper",
    summary: "高速返回 Google 搜索结果的结构化 JSON 接口。",
  },
  shopify: {
    title: "Shopify",
    summary:
      "团队 Shopify 独立站：订单、商品与 SKU、多仓库存、客户、折扣码与履约物流查询及管理。",
  },
  slack: {
    title: "Slack",
    summary:
      "团队 Slack 协作：收发消息、频道与历史记录、表情回应、置顶、成员与用户组、提醒与搜索。",
  },
  snowflake: {
    title: "Snowflake",
    summary:
      "团队 Snowflake 云数仓：浏览数据库、Schema、表与视图结构、计算仓库状态，并提交与轮询 SQL 分析查询。",
  },
  statsig: {
    title: "Statsig",
    summary:
      "团队 Statsig 实验平台：特性开关、A/B 实验与结果、动态配置、指标、分群、自动调优与看板。",
  },
  statuspage: {
    title: "Statuspage",
    summary:
      "团队 Statuspage 服务状态页：故障通告、计划维护、组件状态、指标、订阅者与模板管理。",
  },
  steel: {
    title: "Steel",
    summary:
      "团队 Steel 云端浏览器 API：动态网页渲染抓取、全页截图、PDF 生成以及可操控的云端 Playwright/CDP 会话。",
  },
  strale: {
    title: "Strale",
    summary:
      "一站式聚合数百种商业合规工具：企业工商注册、VAT 与 IBAN 校验、股权结构、制裁筛查与网页提取。",
  },
  stripe: {
    title: "Stripe",
    summary:
      "团队 Stripe 支付与营收账户：余额、出款、客户、商品与定价、订阅、账单、收款、退款、付款链接、拒付与事件审计。",
  },
  supabase: {
    title: "Supabase",
    summary:
      "团队 Supabase 项目：SQL 与迁移、备份、分支、Edge Functions、自定义域名、网络白名单与 Auth 配置。",
  },
  surf: {
    title: "Surf",
    summary:
      "加密货币与美股数据：行情、代币、钱包、链上 SQL、聪明钱、预测市场、基金与公告。",
  },
  tavily: {
    title: "Tavily",
    summary: "专为 AI Agent 打造的网页搜索与正文提取接口。",
  },
  telegram: {
    title: "Telegram 机器人",
    summary:
      "团队 Telegram 机器人：发送编辑消息、投票、群聊信息与成员、群管与机器人指令配置。",
  },
  "the-companies-api": {
    title: "The Companies API",
    summary:
      "按域名查询公司档案、行业、规模、技术栈、融资与社交主页，支持按属性或自然语言搜索。",
  },
  theirstack: {
    title: "TheirStack",
    summary:
      "基于官网招聘与 ATS 数据的全球职位、招聘信号、公司技术栈与采购意图。",
  },
  tikhub: {
    title: "TikHub",
    summary:
      "抖音、TikTok、小红书、B 站、微博、Instagram、YouTube、X 等多平台公开主页、视频、评论与热榜。",
  },
  tinyfish: {
    title: "TinyFish",
    summary:
      "在真实浏览器中执行任务的 Web Agent，支持网页搜索、批量抓取、带引用研究、监测与数据集。",
  },
  trello: {
    title: "Trello",
    summary:
      "团队 Trello 看板：看板、列表、卡片与评论、检查清单、标签、自定义字段、成员与搜索。",
  },
  turso: {
    title: "Turso",
    summary:
      "团队 Turso 数据库：数据库与配置、用量、分组与地域、组织成员、邀请、套餐与审计日志。",
  },
  "twitterapi-io": {
    title: "TwitterAPI.io",
    summary:
      "X (Twitter) 公开数据：用户主页、推文、粉丝、搜索、列表、社区与热门趋势。",
  },
  upstash: {
    title: "Upstash",
    summary:
      "团队 Upstash 无服务器数据：Redis 数据库、Vector 与 Search 索引、QStash 预算、备份与用量统计。",
  },
  vaquill: {
    title: "Vaquill",
    summary:
      "美国法律数据库：成文法、行政法规、法案与立法记录，含全文、引文、历史与变更提醒。",
  },
  vercel: {
    title: "Vercel",
    summary:
      "团队 Vercel 账户：项目、部署、域名与 DNS、别名、Edge Config、防火墙、特性开关、日志与分析。",
  },
  webflow: {
    title: "Webflow",
    summary:
      "团队 Webflow 建站：站点、页面、CMS 集合与条目、表单、素材、电商订单商品、重定向与 Webhook。",
  },
  "whatsapp-business": {
    title: "WhatsApp Business",
    summary:
      "团队 WhatsApp Business 云端接口：模板与客户消息发送、消息模板管理、号码与企业资料查询及媒体元数据拉取。",
  },
  wordpress: {
    title: "WordPress",
    summary:
      "团队 WordPress 内容管理系统（WordPress.com 与 Jetpack 站点）：文章与页面草稿发布、分类标签、评论审核、媒体库与站内检索。",
  },
  x: {
    title: "X",
    summary:
      "团队 X 账号管理：发推、点赞、转发、搜索推文、时间线、用户与粉丝、列表、书签与私信。",
  },
  xero: {
    title: "Xero",
    summary:
      "团队 Xero 财务账簿：发票、联系人、收付款、银行流水、会计科目、凭证、税率与财务报表。",
  },
  "yahoo-finance": {
    title: "Yahoo 财经",
    summary:
      "来自 Yahoo Finance 的股票、指数、外汇与加密货币实时价格和历史行情。",
  },
  youtube: {
    title: "YouTube",
    summary:
      "团队 YouTube 频道管理：视频与数据统计、播放列表、评论、订阅、直播、搜索与频道报表。",
  },
  zendesk: {
    title: "Zendesk",
    summary:
      "团队 Zendesk 客服工单系统：工单检索与分诊、内部备注与客户回复、队列视图、SLA 指标与客户组织查询。",
  },
  "zoho-mail": {
    title: "Zoho Mail",
    summary:
      "成员的 Zoho Mail 邮箱：搜索与阅读邮件、列出文件夹与标签、发送与回复、保存草稿，以及标记已读、归档、移动或移入回收站。",
  },
};

export function capabilityCopy(
  name: string,
  fallback: LocalizedCatalogEntry,
  locale: Locale = "en",
): LocalizedCatalogEntry {
  if (locale !== "zh-cn") return fallback;
  return CAPABILITIES_ZH[name] ?? fallback;
}

export function providerCopy(
  name: string,
  fallback: LocalizedCatalogEntry,
  locale: Locale = "en",
): LocalizedCatalogEntry {
  if (locale !== "zh-cn") return fallback;
  return PROVIDERS_ZH[name] ?? fallback;
}
