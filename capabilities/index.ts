import type { CapabilityDefinition } from "@duang-ai/engine/definition";
import { adsGoogleSearch } from "./ads.google.search";
import { adsLinkedinSearch } from "./ads.linkedin.search";
import { adsMetaSearch } from "./ads.meta.search";
import { adsMetaTranscript } from "./ads.meta.transcript";
import { adsTiktokSearch } from "./ads.tiktok.search";
import { aiModelsSearch } from "./ai.models.search";
import { aiSearchMonitor } from "./ai.search.monitor";
import { airQualityCurrent } from "./air.quality.current";
import { alibaba1688ProductsSearch } from "./alibaba1688.products.search";
import { amazonAutocompleteSuggest } from "./amazon.autocomplete.suggest";
import { amazonBestsellersList } from "./amazon.bestsellers.list";
import { amazonCategoryProducts } from "./amazon.category.products";
import { amazonDealsList } from "./amazon.deals.list";
import { amazonKeywordsIdeas } from "./amazon.keywords.ideas";
import { amazonKeywordsVolume } from "./amazon.keywords.volume";
import { amazonProductCompetitors } from "./amazon.product.competitors";
import { amazonProductGet } from "./amazon.product.get";
import { amazonProductGtin } from "./amazon.product.gtin";
import { amazonProductKeywords } from "./amazon.product.keywords";
import { amazonProductOffers } from "./amazon.product.offers";
import { amazonProductReviews } from "./amazon.product.reviews";
import { amazonProductSales } from "./amazon.product.sales";
import { amazonProductStock } from "./amazon.product.stock";
import { amazonProductVariants } from "./amazon.product.variants";
import { amazonProductsSearch } from "./amazon.products.search";
import { amazonSellerGet } from "./amazon.seller.get";
import { appsAndroidReviews } from "./apps.android.reviews";
import { appsAndroidSearch } from "./apps.android.search";
import { appsIosReviews } from "./apps.ios.reviews";
import { appsIosSearch } from "./apps.ios.search";
import { bilibiliUserVideos } from "./bilibili.user.videos";
import { bilibiliVideoComments } from "./bilibili.video.comments";
import { bilibiliVideoGet } from "./bilibili.video.get";
import { bilibiliVideosSearch } from "./bilibili.videos.search";
import { blueskyUserPosts } from "./bluesky.user.posts";
import { blueskyUserProfile } from "./bluesky.user.profile";
import { clinicalTrialsSearch } from "./clinical.trials.search";
import { companiesEnrich } from "./companies.enrich";
import { companiesFundingRounds } from "./companies.funding.rounds";
import { companiesRegistrySearch } from "./companies.registry.search";
import { companiesSearch } from "./companies.search";
import { companiesTechnographics } from "./companies.technographics";
import { complianceSanctionsSearch } from "./compliance.sanctions.search";
import { creatorsEmailFind } from "./creators.email.find";
import { cryptoCandles } from "./crypto.candles";
import { cryptoFundingRate } from "./crypto.funding.rate";
import { cryptoMarkets } from "./crypto.markets";
import { cryptoOpenInterest } from "./crypto.open.interest";
import { cryptoPrice } from "./crypto.price";
import { cryptoWalletBalances } from "./crypto.wallet.balances";
import { docsLibrariesSearch } from "./docs.libraries.search";
import { docsLibrarySnippets } from "./docs.library.snippets";
import { domainDnsLookup } from "./domain.dns.lookup";
import { domainWhoisLookup } from "./domain.whois.lookup";
import { douyinCreatorAudience } from "./douyin.creator.audience";
import { douyinCreatorsCommercial } from "./douyin.creators.commercial";
import { douyinTrendingList } from "./douyin.trending.list";
import { douyinUserProfile } from "./douyin.user.profile";
import { douyinUserVideos } from "./douyin.user.videos";
import { douyinVideoComments } from "./douyin.video.comments";
import { douyinVideoGet } from "./douyin.video.get";
import { douyinVideosSearch } from "./douyin.videos.search";
import { drugsSearch } from "./drugs.search";
import { ebayProductsSearch } from "./ebay.products.search";
import { economyCountryIndicators } from "./economy.country.indicators";
import { economyExchangeRates } from "./economy.exchange.rates";
import { economySeriesObservations } from "./economy.series.observations";
import { economySeriesSearch } from "./economy.series.search";
import { facebookPagePosts } from "./facebook.page.posts";
import { facebookPageProfile } from "./facebook.page.profile";
import { facebookPostsSearch } from "./facebook.posts.search";
import { flightsSearch } from "./flights.search";
import { githubTrendingList } from "./github.trending.list";
import { googleAutocompleteSuggest } from "./google.autocomplete.suggest";
import { googleKeywordsIdeas } from "./google.keywords.ideas";
import { googleKeywordsVolume } from "./google.keywords.volume";
import { googleMapsReviews } from "./google.maps.reviews";
import { googleSerpMaps } from "./google.serp.maps";
import { googleSerpOrganic } from "./google.serp.organic";
import { googleTrendsInterest } from "./google.trends.interest";
import { googleTrendsRelated } from "./google.trends.related";
import { governmentContractsSearch } from "./government.contracts.search";
import { hackernewsStoriesSearch } from "./hackernews.stories.search";
import { imagesSearch } from "./images.search";
import { instagramHashtagPosts } from "./instagram.hashtag.posts";
import { instagramPostComments } from "./instagram.post.comments";
import { instagramPostGet } from "./instagram.post.get";
import { instagramPostTranscript } from "./instagram.post.transcript";
import { instagramUserPosts } from "./instagram.user.posts";
import { instagramUserProfile } from "./instagram.user.profile";
import { instagramUserReels } from "./instagram.user.reels";
import { jdProductsSearch } from "./jd.products.search";
import { jobsCompanyList } from "./jobs.company.list";
import { jobsSearch } from "./jobs.search";
import { kuaishouVideosSearch } from "./kuaishou.videos.search";
import { legalCasesSearch } from "./legal.cases.search";
import { legalStatutesSearch } from "./legal.statutes.search";
import { linkedinCompanyPosts } from "./linkedin.company.posts";
import { linkedinCompanyProfile } from "./linkedin.company.profile";
import { linkedinPersonProfile } from "./linkedin.person.profile";
import { linkedinPostsSearch } from "./linkedin.posts.search";
import { newsSearch } from "./news.search";
import { packagesGet } from "./packages.get";
import { papersSearch } from "./papers.search";
import { patentsSearch } from "./patents.search";
import { peopleEmailFind } from "./people.email.find";
import { peopleEmailVerify } from "./people.email.verify";
import { peopleEnrich } from "./people.enrich";
import { peoplePhoneFind } from "./people.phone.find";
import { peopleSearch } from "./people.search";
import { pinterestPinsSearch } from "./pinterest.pins.search";
import { podcastsSearch } from "./podcasts.search";
import { predictionMarketsList } from "./prediction.markets.list";
import { predictionMarketsSearch } from "./prediction.markets.search";
import { productsGet } from "./products.get";
import { productsSearch } from "./products.search";
import { redditPostGet } from "./reddit.post.get";
import { redditPostsSearch } from "./reddit.posts.search";
import { redditSubredditPosts } from "./reddit.subreddit.posts";
import { securityVulnerabilitiesSearch } from "./security.vulnerabilities.search";
import { securityVulnerabilityGet } from "./security.vulnerability.get";
import { seoBacklinksAnchors } from "./seo.backlinks.anchors";
import { seoBacklinksDomains } from "./seo.backlinks.domains";
import { seoBacklinksList } from "./seo.backlinks.list";
import { seoBacklinksSummary } from "./seo.backlinks.summary";
import { seoDomainCompetitors } from "./seo.domain.competitors";
import { seoDomainKeywords } from "./seo.domain.keywords";
import { seoDomainRank } from "./seo.domain.rank";
import { seoDomainTraffic } from "./seo.domain.traffic";
import { spotifyTracksSearch } from "./spotify.tracks.search";
import { stocksFilingsSearch } from "./stocks.filings.search";
import { stocksFinancialsGet } from "./stocks.financials.get";
import { stocksQuote } from "./stocks.quote";
import { stocksSearch } from "./stocks.search";
import { taobaoProductsSearch } from "./taobao.products.search";
import { telegramChannelPosts } from "./telegram.channel.posts";
import { telegramChannelProfile } from "./telegram.channel.profile";
import { threadsPostsSearch } from "./threads.posts.search";
import { threadsUserPosts } from "./threads.user.posts";
import { threadsUserProfile } from "./threads.user.profile";
import { tiktokShopReviews } from "./tiktok.shop.reviews";
import { tiktokShopSearch } from "./tiktok.shop.search";
import { tiktokUserProfile } from "./tiktok.user.profile";
import { tiktokUserVideos } from "./tiktok.user.videos";
import { tiktokUsersSearch } from "./tiktok.users.search";
import { tiktokVideoComments } from "./tiktok.video.comments";
import { tiktokVideoGet } from "./tiktok.video.get";
import { tiktokVideoTranscript } from "./tiktok.video.transcript";
import { tiktokVideosSearch } from "./tiktok.videos.search";
import { tripadvisorSearch } from "./tripadvisor.search";
import { trustpilotBusinessesSearch } from "./trustpilot.businesses.search";
import { trustpilotReviewsList } from "./trustpilot.reviews.list";
import { walmartProductsSearch } from "./walmart.products.search";
import { weatherCurrent } from "./weather.current";
import { weatherHistory } from "./weather.history";
import { webPageLighthouse } from "./web.page.lighthouse";
import { webPageRead } from "./web.page.read";
import { webSearch } from "./web.search";
import { webSiteUrls } from "./web.site.urls";
import { wechatAccountGet } from "./wechat.account.get";
import { weiboPostsSearch } from "./weibo.posts.search";
import { weiboTrendingList } from "./weibo.trending.list";
import { wikipediaArticleSummary } from "./wikipedia.article.summary";
import { wikipediaArticlesSearch } from "./wikipedia.articles.search";
import { xTweetGet } from "./x.tweet.get";
import { xTweetReplies } from "./x.tweet.replies";
import { xTweetsSearch } from "./x.tweets.search";
import { xUserProfile } from "./x.user.profile";
import { xUserTweets } from "./x.user.tweets";
import { xiaohongshuCreatorAudience } from "./xiaohongshu.creator.audience";
import { xiaohongshuCreatorCommercial } from "./xiaohongshu.creator.commercial";
import { xiaohongshuCreatorsCommercial } from "./xiaohongshu.creators.commercial";
import { xiaohongshuNoteComments } from "./xiaohongshu.note.comments";
import { xiaohongshuNoteGet } from "./xiaohongshu.note.get";
import { xiaohongshuNotesSearch } from "./xiaohongshu.notes.search";
import { xiaohongshuUserNotes } from "./xiaohongshu.user.notes";
import { xiaohongshuUserProfile } from "./xiaohongshu.user.profile";
import { xiaohongshuUsersSearch } from "./xiaohongshu.users.search";
import { yelpBusinessesSearch } from "./yelp.businesses.search";
import { youtubeChannelProfile } from "./youtube.channel.profile";
import { youtubeChannelVideos } from "./youtube.channel.videos";
import { youtubeVideoComments } from "./youtube.video.comments";
import { youtubeVideoGet } from "./youtube.video.get";
import { youtubeVideoTranscript } from "./youtube.video.transcript";
import { youtubeVideosSearch } from "./youtube.videos.search";
import { zhihuContentSearch } from "./zhihu.content.search";
import { zhihuTrendingList } from "./zhihu.trending.list";
import { zhihuUserProfile } from "./zhihu.user.profile";

/** Every capability of the catalog. Each is compiled and checked where the catalog is loaded. */
export const definitions: readonly CapabilityDefinition[] = [
  adsGoogleSearch,
  adsLinkedinSearch,
  adsMetaSearch,
  adsTiktokSearch,
  airQualityCurrent,
  aiSearchMonitor,
  alibaba1688ProductsSearch,
  amazonAutocompleteSuggest,
  amazonBestsellersList,
  amazonCategoryProducts,
  amazonDealsList,
  amazonKeywordsIdeas,
  amazonKeywordsVolume,
  amazonProductCompetitors,
  amazonProductGet,
  amazonProductGtin,
  amazonProductKeywords,
  amazonProductOffers,
  amazonProductReviews,
  amazonProductSales,
  amazonProductStock,
  amazonProductVariants,
  amazonSellerGet,
  appsAndroidSearch,
  appsIosSearch,
  bilibiliUserVideos,
  bilibiliVideoComments,
  bilibiliVideoGet,
  bilibiliVideosSearch,
  blueskyUserPosts,
  blueskyUserProfile,
  companiesEnrich,
  complianceSanctionsSearch,
  companiesFundingRounds,
  companiesSearch,
  companiesTechnographics,
  cryptoCandles,
  cryptoFundingRate,
  cryptoMarkets,
  cryptoOpenInterest,
  cryptoPrice,
  cryptoWalletBalances,
  docsLibrariesSearch,
  docsLibrarySnippets,
  domainDnsLookup,
  domainWhoisLookup,
  douyinTrendingList,
  douyinUserProfile,
  douyinUserVideos,
  douyinVideoComments,
  douyinVideoGet,
  douyinVideosSearch,
  economySeriesObservations,
  economySeriesSearch,
  facebookPagePosts,
  facebookPageProfile,
  facebookPostsSearch,
  flightsSearch,
  githubTrendingList,
  googleAutocompleteSuggest,
  googleKeywordsIdeas,
  googleKeywordsVolume,
  googleSerpMaps,
  googleSerpOrganic,
  googleTrendsInterest,
  googleTrendsRelated,
  hackernewsStoriesSearch,
  imagesSearch,
  instagramHashtagPosts,
  instagramPostComments,
  instagramPostGet,
  instagramUserPosts,
  instagramUserProfile,
  instagramUserReels,
  jdProductsSearch,
  jobsSearch,
  kuaishouVideosSearch,
  legalCasesSearch,
  legalStatutesSearch,
  linkedinCompanyPosts,
  linkedinCompanyProfile,
  linkedinPersonProfile,
  linkedinPostsSearch,
  newsSearch,
  papersSearch,
  peopleEmailFind,
  peopleEmailVerify,
  peopleEnrich,
  peoplePhoneFind,
  peopleSearch,
  pinterestPinsSearch,
  redditPostGet,
  redditPostsSearch,
  redditSubredditPosts,
  seoBacklinksAnchors,
  seoBacklinksDomains,
  seoBacklinksList,
  seoBacklinksSummary,
  seoDomainCompetitors,
  seoDomainKeywords,
  seoDomainTraffic,
  spotifyTracksSearch,
  stocksFilingsSearch,
  stocksQuote,
  stocksSearch,
  taobaoProductsSearch,
  telegramChannelPosts,
  telegramChannelProfile,
  threadsPostsSearch,
  threadsUserPosts,
  threadsUserProfile,
  tiktokShopSearch,
  tiktokUserProfile,
  tiktokUserVideos,
  tiktokUsersSearch,
  tiktokVideoComments,
  tiktokVideoGet,
  tiktokVideosSearch,
  weatherCurrent,
  weatherHistory,
  predictionMarketsList,
  predictionMarketsSearch,
  productsGet,
  productsSearch,
  webPageLighthouse,
  webPageRead,
  webSearch,
  webSiteUrls,
  wechatAccountGet,
  weiboPostsSearch,
  weiboTrendingList,
  xTweetGet,
  xTweetReplies,
  xTweetsSearch,
  xUserProfile,
  xUserTweets,
  xiaohongshuNoteComments,
  xiaohongshuNoteGet,
  xiaohongshuNotesSearch,
  xiaohongshuUserNotes,
  xiaohongshuUserProfile,
  xiaohongshuUsersSearch,
  youtubeChannelProfile,
  youtubeChannelVideos,
  youtubeVideoComments,
  youtubeVideoGet,
  youtubeVideoTranscript,
  youtubeVideosSearch,
  zhihuContentSearch,
  zhihuTrendingList,
  zhihuUserProfile,
  adsMetaTranscript,
  amazonProductsSearch,
  ebayProductsSearch,
  walmartProductsSearch,
  yelpBusinessesSearch,
  tripadvisorSearch,
  trustpilotBusinessesSearch,
  trustpilotReviewsList,
  appsAndroidReviews,
  appsIosReviews,
  creatorsEmailFind,
  douyinCreatorAudience,
  douyinCreatorsCommercial,
  googleMapsReviews,
  instagramPostTranscript,
  tiktokShopReviews,
  tiktokVideoTranscript,
  xiaohongshuCreatorAudience,
  xiaohongshuCreatorCommercial,
  xiaohongshuCreatorsCommercial,
  aiModelsSearch,
  clinicalTrialsSearch,
  companiesRegistrySearch,
  drugsSearch,
  governmentContractsSearch,
  jobsCompanyList,
  packagesGet,
  patentsSearch,
  podcastsSearch,
  securityVulnerabilitiesSearch,
  securityVulnerabilityGet,
  seoDomainRank,
  stocksFinancialsGet,
  economyCountryIndicators,
  economyExchangeRates,
  wikipediaArticlesSearch,
  wikipediaArticleSummary,
];
