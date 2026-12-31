import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { operationInputOf } from "@duang-ai/engine/capability";
import { withoutCost } from "@duang-ai/engine/cost";
import {
  at,
  Declined,
  type Input,
  type InputData,
  type Json,
  type Operation,
} from "@duang-ai/engine/definition";
import { undescribedParameters, validateInput } from "@duang-ai/engine/input";
import { boundsOf, usageOf } from "@duang-ai/engine/metering";
import { nextPage, nextRequest } from "@duang-ai/engine/paging";
import { prepareRequest } from "@duang-ai/engine/request";
import { classify, outputProblems } from "@duang-ai/engine/response";
import { definitions } from "@duang-ai/providers";
import { describe, expect, test } from "vitest";
import tikhubCosts from "../../../providers/tikhub/costs.json" with {
  type: "json",
};
import { catalog, namedOperation, shipping } from "./support/provider";

interface Fixture {
  readonly operation: string;
  readonly input: InputData;
  readonly request: {
    readonly method: string;
    readonly url: string;
    /** Absent for a request that has no body. */
    readonly body?: Json;
  };
  readonly response: {
    readonly status: number;
    readonly headers: Record<string, string>;
    readonly body: Json;
  };
}

const ROOT = resolve(import.meta.dirname, "../../../providers");
// Every recording of every provider is read, so every provider is loaded.
shipping(...definitions);

// What each recorded response must be read as. A fixture with no entry here fails, so a new
// recording cannot sit in the repository unchecked.
const EXPECTED: Record<string, string> = {
  "exa/search-invalid-key": "credential_refused",
  "exa/contents-invalid-key": "credential_refused",
  "exa/search": "succeeded",
  "exa/search-20-results": "succeeded",
  "exa/search-contents": "succeeded",
  "exa/search-no-result": "no_result",
  "exa/find-similar": "succeeded",
  "exa/contents": "succeeded",
  "exa/answer": "succeeded",
  "exa/create-agent-run": "succeeded",
  "exa/get-agent-run": "succeeded",
  "tavily/search": "succeeded",
  "tavily/search-answer": "succeeded",
  "tavily/extract": "succeeded",
  "tavily/extract-failed": "no_result",
  "tavily/search-invalid-key": "credential_refused",
  "tavily/search-credits": "succeeded",
  "tavily/search-advanced-credits": "succeeded",
  "tavily/extract-five-credits": "succeeded",
  "tavily/extract-five-advanced-credits": "succeeded",
  "tavily/map": "succeeded",
  "tavily/map-instructions": "succeeded",
  "tavily/crawl": "succeeded",
  "tavily/extract-invalid-key": "credential_refused",
  "firecrawl/scrape-invalid-key": "credential_refused",
  "firecrawl/search-invalid-key": "credential_refused",
  "firecrawl/scrape": "succeeded",
  "firecrawl/scrape-formats": "succeeded",
  "firecrawl/scrape-unreachable": "no_result",
  "firecrawl/search": "succeeded",
  "firecrawl/search-scraped": "succeeded",
  "firecrawl/search-no-result": "no_result",
  "firecrawl/map": "succeeded",
  "firecrawl/crawl": "succeeded",
  "firecrawl/crawl-status": "succeeded",
  "firecrawl/batch-scrape": "succeeded",
  "firecrawl/batch-scrape-status": "succeeded",
  "firecrawl/extract": "succeeded",
  "firecrawl/extract-status": "succeeded",
  "serper/search": "succeeded",
  "serper/search-num-20": "succeeded",
  "serper/search-num-100": "succeeded",
  "serper/search-no-result": "no_result",
  "serper/search-invalid-key": "credential_refused",
  "serper/maps": "succeeded",
  "serper/maps-no-result": "no_result",
  "serper/images": "succeeded",
  "serper/videos": "succeeded",
  "serper/news": "succeeded",
  "serper/places": "succeeded",
  "serper/shopping": "succeeded",
  "serper/scholar": "succeeded",
  "serper/patents": "succeeded",
  "serper/autocomplete": "succeeded",
  "serper/reviews": "succeeded",
  "serper/lens": "succeeded",
  "serper/scrape-page": "succeeded",
  "serpapi/search": "succeeded",
  "serpapi/search-localized": "succeeded",
  "serpapi/search-page-2": "succeeded",
  "serpapi/search-invalid-key": "credential_refused",
  "serpapi/search-no-result": "no_result",
  "serpapi/maps-search": "succeeded",
  "serpapi/maps-search-around": "succeeded",
  "serpapi/maps-search-page-2": "succeeded",
  "serpapi/maps-place": "succeeded",
  "serpapi/autocomplete": "succeeded",
  "serpapi/autocomplete-localized": "succeeded",
  "serpapi/news-search": "succeeded",
  "serpapi/news-search-localized": "succeeded",
  "serpapi/shopping-search": "succeeded",
  "serpapi/shopping-search-filtered": "succeeded",
  "serpapi/images-search": "succeeded",
  "serpapi/images-search-page-2": "succeeded",
  "serpapi/images-search-recent": "succeeded",
  "serpapi/videos-search": "succeeded",
  "serpapi/videos-search-page-2": "succeeded",
  "serpapi/scholar-search": "succeeded",
  "serpapi/scholar-search-page-2": "succeeded",
  "serpapi/jobs-search": "succeeded",
  "serpapi/trends-interest-over-time": "succeeded",
  "serpapi/trends-interest-over-time-compared": "succeeded",
  "serpapi/trends-interest-by-region": "succeeded",
  "serpapi/trends-related-topics": "succeeded",
  "serpapi/trends-related-queries": "succeeded",
  "serpapi/amazon-search": "succeeded",
  "serpapi/amazon-autocomplete": "succeeded",
  "serpapi/apple-app-store-search": "succeeded",
  "serpapi/google-patents": "succeeded",
  "serpapi/apple-reviews": "succeeded",
  "serpapi/google-play-reviews": "succeeded",
  "serpapi/google-play-search": "succeeded",
  "serpapi/google-maps-reviews": "succeeded",
  "serpapi/ebay-search": "succeeded",
  "serpapi/walmart-search": "succeeded",
  "serpapi/yelp-search": "succeeded",
  "serpapi/tripadvisor-search": "succeeded",
  "serpapi/flights-search": "succeeded",
  "dataforseo/search-volume-invalid-key": "credential_refused",
  "dataforseo/keyword-ideas-invalid-key": "credential_refused",
  "dataforseo/keyword-ideas-invalid-input": "provider_rejected",
  "dataforseo/search-volume": "succeeded",
  "dataforseo/search-volume-no-data": "no_result",
  "dataforseo/keyword-ideas": "succeeded",
  "dataforseo/keyword-ideas-page-2": "succeeded",
  "dataforseo/keyword-ideas-no-result": "no_result",
  "dataforseo/serp-live-regular": "succeeded",
  "dataforseo/serp-live-advanced": "succeeded",
  "dataforseo/serp-task-post": "succeeded",
  "dataforseo/serp-task-get": "succeeded",
  "dataforseo/trustpilot-search-task-post": "succeeded",
  "dataforseo/trustpilot-search-task-get": "succeeded",
  "dataforseo/trustpilot-reviews-task-post": "succeeded",
  "dataforseo/trustpilot-reviews-task-get": "succeeded",
  "dataforseo/backlinks-summary": "succeeded",
  "dataforseo/domain-rank-overview": "succeeded",
  "dataforseo/ranked-keywords": "succeeded",
  "dataforseo/instant-pages": "succeeded",
  "dataforseo/domain-technologies": "succeeded",
  "dataforseo/trends-explore": "succeeded",
  "dataforseo/competitors-domain": "succeeded",
  "dataforseo/backlinks-anchors": "succeeded",
  "dataforseo/on-page-lighthouse": "succeeded",
  "dataforseo/app-apple-search": "succeeded",
  "dataforseo/app-google-search": "succeeded",
  "dataforseo/amazon-products": "succeeded",
  "dataforseo/amazon-asin": "succeeded",
  "dataforseo/amazon-sellers": "succeeded",
  "dataforseo/amazon-search-volume": "succeeded",
  "dataforseo/amazon-related-keywords": "succeeded",
  "dataforseo/amazon-ranked-keywords": "succeeded",
  "dataforseo/amazon-product-competitors": "succeeded",
  "hacker-news/stories": "succeeded",
  "hacker-news/stories-show": "succeeded",
  "hacker-news/item": "succeeded",
  "hacker-news/item-no-result": "no_result",
  "hacker-news/user": "succeeded",
  "hacker-news/user-no-result": "no_result",
  "hacker-news/max-item": "succeeded",
  "hacker-news/updates": "succeeded",
  "hacker-news/search": "succeeded",
  "hacker-news/search-no-result": "no_result",
  "hacker-news/search-by-date": "succeeded",
  "hacker-news/thread": "succeeded",
  "hacker-news/thread-no-result": "no_result",
  "binance/price": "succeeded",
  "binance/price-no-result": "no_result",
  "binance/book-ticker": "succeeded",
  "binance/ticker-24h": "succeeded",
  "binance/depth": "succeeded",
  "binance/klines": "succeeded",
  "binance/trades": "succeeded",
  "binance/average-price": "succeeded",
  "binance/symbol-info": "succeeded",
  "binance/usds-futures-mark-price": "succeeded",
  "binance/usds-futures-funding-rate-history": "succeeded",
  "binance/usds-futures-open-interest": "succeeded",
  "binance/usds-futures-open-interest-no-result": "no_result",
  "binance/usds-futures-long-short-ratio": "succeeded",
  "binance/coin-futures-mark-price": "succeeded",
  "binance/options-mark-price": "succeeded",
  "binance/options-index-price": "succeeded",
  "cloudflare-dns/resolve": "succeeded",
  "cloudflare-dns/resolve-mx": "succeeded",
  "cloudflare-dns/resolve-tlsa": "succeeded",
  "cloudflare-dns/resolve-txt": "succeeded",
  "cloudflare-dns/resolve-nxdomain": "no_result",
  "cloudflare-dns/resolve-no-records": "no_result",
  "cloudflare-dns/resolve-dnssec-failed": "succeeded",
  "defillama/chains": "succeeded",
  "defillama/chain-tvl-history": "succeeded",
  "defillama/protocol-tvl": "succeeded",
  "defillama/protocol-tvl-no-result": "no_result",
  "defillama/stablecoins": "succeeded",
  "defillama/token-prices": "succeeded",
  "defillama/token-prices-no-result": "no_result",
  "defillama/token-price-history": "succeeded",
  "defillama/token-price-chart": "succeeded",
  "defillama/chain-tvl-history-all": "succeeded",
  "defillama/block": "succeeded",
  "defillama/percentage": "succeeded",
  "defillama/prices-first": "succeeded",
  "defillama/stablecoinchains": "succeeded",
  "defillama/stablecoincharts": "succeeded",
  "defillama/pool-chart": "succeeded",
  "defillama/overview-open-interest": "succeeded",
  "defillama/summary-fees": "succeeded",
  "defillama/summary-fees-no-result": "no_result",
  "jina-reader/read": "succeeded",
  "jina-reader/read-no-result": "no_result",
  "jina-reader/read-invalid-key": "credential_refused",
  "jina-reader/search": "succeeded",
  "jina-reader/search-content": "succeeded",
  "jina-reader/search-no-result": "no_result",
  "jina-reader/search-invalid-key": "credential_refused",
  "jina-reader/embed": "succeeded",
  "jina-reader/embed-invalid-key": "credential_refused",
  "jina-reader/rerank": "succeeded",
  "jina-reader/classify": "succeeded",
  "jina-reader/transcribe": "succeeded",
  "jina-reader/list-models": "succeeded",
  "jina-reader/get-model": "succeeded",
  "jina-reader/segment": "succeeded",
  "rdap/domain-com": "succeeded",
  "rdap/domain-net": "succeeded",
  "rdap/domain-com-no-result": "no_result",
  "rdap/domain-org": "succeeded",
  "rdap/domain-org-no-result": "no_result",
  "rdap/domain-club": "succeeded",
  "rdap/domain-uk": "succeeded",
  "rdap/domain-nl": "succeeded",
  "rdap/domain-nl-no-result": "no_result",
  "rdap/domain-google-registry": "succeeded",
  "rdap/domain-identity-digital": "succeeded",
  "rdap/ip-arin": "succeeded",
  "rdap/ip-arin-other-registry": "provider_rejected",
  "rdap/ip-ripe": "succeeded",
  "rdap/ip-apnic": "succeeded",
  "rdap/autnum-ripe": "succeeded",
  "rdap/autnum-arin-no-result": "no_result",
  "rdap/entity-ripe": "succeeded",
  "rdap/bootstrap-asn": "succeeded",
  "yahoo-finance/chart": "succeeded",
  "yahoo-finance/chart-forex": "succeeded",
  "yahoo-finance/chart-no-result": "no_result",
  "yahoo-finance/search": "succeeded",
  "yahoo-finance/search-no-result": "no_result",
  "yahoo-finance/trending": "succeeded",
  "yahoo-finance/spark": "succeeded",
  "yahoo-finance/spark-no-result": "no_result",
  "yahoo-finance/screener": "succeeded",
  "yahoo-finance/screener-no-result": "no_result",
  "yahoo-finance/fundamentals": "succeeded",
  "yahoo-finance/fundamentals-no-result": "no_result",
  "yahoo-finance/recommendations": "succeeded",
  "yahoo-finance/recommendations-no-result": "no_result",
  "yahoo-finance/market-summary": "succeeded",
  "yahoo-finance/lookup": "succeeded",
  "yahoo-finance/lookup-no-result": "no_result",
  "okx/ticker": "succeeded",
  "okx/ticker-no-result": "no_result",
  "okx/order-book": "succeeded",
  "okx/candles": "succeeded",
  "okx/trades": "succeeded",
  "okx/instruments": "succeeded",
  "okx/funding-rate": "succeeded",
  "okx/open-interest": "succeeded",
  "open-meteo/forecast": "succeeded",
  "open-meteo/forecast-unknown-variable": "provider_rejected",
  "open-meteo/history": "succeeded",
  "open-meteo/geocode": "succeeded",
  "open-meteo/geocode-no-result": "no_result",
  "open-meteo/elevation": "succeeded",
  "open-meteo/geocode-get": "succeeded",
  "open-meteo/air-quality": "succeeded",
  "open-meteo/marine": "succeeded",
  "open-meteo/flood": "succeeded",
  "openalex/search-works": "succeeded",
  "openalex/search-works-no-result": "no_result",
  "openalex/search-works-invalid-filter": "provider_rejected",
  "openalex/search-works-invalid-key": "credential_refused",
  "openalex/work": "succeeded",
  "openalex/search-authors": "succeeded",
  "openalex/author": "succeeded",
  "openalex/search-institutions": "succeeded",
  "openalex/search-sources": "succeeded",
  "openalex/search-topics": "succeeded",
  "openalex/search-countries": "succeeded",
  "openalex/group-by-type": "succeeded",
  "openalex/entity-institution": "succeeded",
  "openalex/entity-country": "succeeded",
  "openalex/autocomplete": "succeeded",
  "openalex/autocomplete-no-result": "no_result",
  "openalex/tag-text": "succeeded",
  "sec-edgar/search-companies": "succeeded",
  "sec-edgar/search-companies-no-result": "no_result",
  "sec-edgar/search-filings": "succeeded",
  "sec-edgar/search-filings-no-result": "no_result",
  "sec-edgar/submissions": "succeeded",
  "sec-edgar/submissions-part": "succeeded",
  "sec-edgar/company-facts": "succeeded",
  "sec-edgar/company-concept": "succeeded",
  "sec-edgar/frames": "succeeded",
  "gleif/search-lei": "succeeded",
  "gleif/get-lei": "succeeded",
  "greenhouse/list-jobs": "succeeded",
  "lever/list-postings": "succeeded",
  "npm-registry/get-package": "succeeded",
  "pypi/get-package": "succeeded",
  "crates-io/get-crate": "succeeded",
  "context7/search-libraries": "succeeded",
  "context7/get-library-docs": "succeeded",
  "osv/query-vulns": "succeeded",
  "osv/get-vuln": "succeeded",
  "cve-org/get-cve": "succeeded",
  "usaspending/search-awards": "succeeded",
  "federal-register/search-documents": "succeeded",
  "ecfr/search-regulations": "succeeded",
  "huggingface/search-models": "succeeded",
  "openrouter/list-models": "succeeded",
  "clinicaltrials/search-studies": "succeeded",
  "openfda/search-drug-labels": "succeeded",
  "apple-podcasts/search-podcasts": "succeeded",
  "tranco/domain-rank": "succeeded",
  "ashby/list-jobs": "succeeded",
  "workable/list-jobs": "succeeded",
  "europepmc/search-papers": "succeeded",
  "kalshi/list-events": "succeeded",
  "crossref/search-works": "succeeded",
  "courtlistener/search-opinions": "succeeded",
  "opensanctions/search-entities": "succeeded",
  "prospeo/enrich-person": "succeeded",
  "prospeo/enrich-person-no-match": "no_result",
  "fullenrich/enrich-bulk": "succeeded",
  "fullenrich/get-enrichment": "succeeded",
  "bounceban/verify-single": "succeeded",
  "frankfurter/latest-rates": "succeeded",
  "frankfurter/historical-rates": "succeeded",
  "frankfurter/list-currencies": "succeeded",
  "world-bank/country-indicator": "succeeded",
  "world-bank/get-indicator": "succeeded",
  "wikipedia/search-pages": "succeeded",
  "wikipedia/get-summary": "succeeded",
  "fred/search-series-invalid-key": "credential_refused",
  "fred/search-series": "succeeded",
  "fred/search-series-no-result": "no_result",
  "fred/series": "succeeded",
  "fred/series-no-result": "no_result",
  "fred/observations": "succeeded",
  "fred/observations-units": "succeeded",
  "fred/category": "succeeded",
  "fred/category-children": "succeeded",
  "fred/category-series": "succeeded",
  "fred/releases": "succeeded",
  "fred/sources": "succeeded",
  "fred/tags": "succeeded",
  "fred/release-observations": "succeeded",
  "fred/release-observations-invalid-key": "credential_refused",
  "fred/release-observations-no-result": "no_result",
  "keenable/search-invalid-key": "credential_refused",
  "keenable/search": "succeeded",
  "keenable/search-realtime": "succeeded",
  "keenable/fetch": "succeeded",
  "keenable/fetch-live": "succeeded",
  "keenable/fetch-prompt": "succeeded",
  "cloro/monitor-google-invalid-key": "credential_refused",
  "cloro/get-countries": "succeeded",
  "cloro/get-states": "succeeded",
  "cloro/monitor-google": "succeeded",
  "cloro/monitor-ai-mode": "succeeded",
  "cloro/monitor-chatgpt": "succeeded",
  "channel3/search-invalid-key": "credential_refused",
  "channel3/search": "succeeded",
  "channel3/lookup-product": "succeeded",
  "channel3/get-product-detail": "succeeded",
  "channel3/search-brands": "succeeded",
  "channel3/search-categories": "succeeded",
  "octen/search-invalid-key": "credential_refused",
  "octen/search": "succeeded",
  "octen/pulse-search-lite": "succeeded",
  "octen/pulse-search-standard": "succeeded",
  "octen/news-search": "succeeded",
  "octen/broad-search": "succeeded",
  "search1api/search-invalid-key": "credential_refused",
  "search1api/search": "succeeded",
  "search1api/news": "succeeded",
  "search1api/crawl": "succeeded",
  "search1api/maps": "succeeded",
  "search1api/sitemap": "succeeded",
  "parallel/search-web-invalid-key": "credential_refused",
  "parallel/search-web-fast": "succeeded",
  "parallel/search-web-advanced": "succeeded",
  "parallel/search-web-extra": "succeeded",
  "parallel/extract-pages": "succeeded",
  "parallel/search-images": "succeeded",
  "parallel/search-places": "succeeded",
  "parallel/make-grounded-decision": "succeeded",
  "parallel/search-entities": "succeeded",
  "tinyfish/search-web-invalid-key": "credential_refused",
  "tinyfish/search-web": "succeeded",
  "tinyfish/search-news": "succeeded",
  "tinyfish/fetch-urls-invalid-key": "credential_refused",
  "tinyfish/fetch-urls": "succeeded",
  "context-dev/scrape-web-invalid-key": "credential_refused",
  "context-dev/scrape-web": "succeeded",
  "context-dev/search-web": "succeeded",
  "context-dev/map-urls": "succeeded",
  "context-dev/search-brands": "succeeded",
  "context-dev/retrieve-brand": "succeeded",
  "context-dev/search-news": "succeeded",
  "context-dev/search-companies": "succeeded",
  "context-dev/search-people": "succeeded",
  "the-companies-api/fetch-company-invalid-key": "credential_refused",
  "the-companies-api/fetch-company": "succeeded",
  "the-companies-api/search-companies": "succeeded",
  "the-companies-api/search-similar-companies": "succeeded",
  "the-companies-api/fetch-company-by-email": "succeeded",
  "the-companies-api/fetch-company-context": "succeeded",
  "the-companies-api/count-companies": "succeeded",
  "the-companies-api/search-industries": "succeeded",
  "fundable/get-company-invalid-key": "credential_refused",
  "fundable/get-company": "succeeded",
  "fundable/search-company": "succeeded",
  "fundable/search-deals": "succeeded",
  "fundable/list-investors": "succeeded",
  "fundable/search-industries": "succeeded",
  "fundable/search-locations": "succeeded",
  "vaquill/list-statutes-coverage-invalid-key": "credential_refused",
  "vaquill/list-statutes-coverage": "succeeded",
  "vaquill/resolve-statute-citation": "succeeded",
  "vaquill/search-statutes": "succeeded",
  "vaquill/count-statute-sections": "succeeded",
  "vaquill/list-rulemaking-dockets": "succeeded",
  "vaquill/get-rulemaking-coverage": "succeeded",
  "strale/execute-capability-invalid-key": "credential_refused",
  "strale/execute-capability-free": "succeeded",
  "strale/execute-capability-paid": "succeeded",
  "strale/list-capabilities": "succeeded",
  "strale/search-capabilities": "succeeded",
  "strale/list-solutions": "succeeded",
  "iqair/list-countries-invalid-key": "credential_refused",
  "iqair/get-city-invalid-key": "credential_refused",
  "iqair/list-countries": "succeeded",
  "iqair/list-states": "succeeded",
  "iqair/list-cities": "succeeded",
  "iqair/get-city": "succeeded",
  "iqair/get-nearest-city": "succeeded",
  "theirstack/search-jobs-invalid-key": "credential_refused",
  "theirstack/search-jobs": "succeeded",
  "theirstack/search-jobs-empty": "no_result",
  "theirstack/search-companies": "succeeded",
  "theirstack/technographics": "succeeded",
  "theirstack/buying-intents": "succeeded",
  "theirstack/catalog-keywords": "succeeded",
  "coingecko/simple-price-invalid-key": "credential_refused",
  "coingecko/simple-price": "succeeded",
  "coingecko/coins-markets": "succeeded",
  "coingecko/coins-id": "succeeded",
  "coingecko/coins-id-ohlc": "succeeded",
  "coingecko/coins-id-market-chart": "succeeded",
  "coingecko/search-data": "succeeded",
  "coingecko/trending-search": "succeeded",
  "coingecko/crypto-global": "succeeded",
  "coingecko/token-data-contract-address": "succeeded",
  "cloudflare/zones-invalid-key": "credential_refused",
  "cloudflare/zones-unknown-token": "credential_refused",
  "github/user-invalid-key": "credential_refused",
  "scrapecreators/tiktok-profile-invalid-key": "credential_refused",
  "scrapecreators/tiktok-profile": "succeeded",
  "scrapecreators/tiktok-profile-videos": "succeeded",
  "scrapecreators/tiktok-search-keyword": "succeeded",
  "scrapecreators/tiktok-ad-library-search": "succeeded",
  "scrapecreators/instagram-user-posts": "succeeded",
  "scrapecreators/instagram-user-reels": "succeeded",
  "scrapecreators/instagram-post": "succeeded",
  "scrapecreators/instagram-post-comments": "succeeded",
  "scrapecreators/instagram-search-hashtag": "succeeded",
  "scrapecreators/tiktok-video": "succeeded",
  "scrapecreators/tiktok-search-users": "succeeded",
  "scrapecreators/youtube-channel-videos": "succeeded",
  "scrapecreators/youtube-video": "succeeded",
  "scrapecreators/youtube-video-comments": "succeeded",
  "scrapecreators/reddit-subreddit": "succeeded",
  "scrapecreators/reddit-post-comments": "succeeded",
  "scrapecreators/twitter-tweet": "succeeded",
  "scrapecreators/linkedin-company": "succeeded",
  "scrapecreators/linkedin-company-posts": "succeeded",
  "scrapecreators/linkedin-search-posts": "succeeded",
  "scrapecreators/linkedin-ads-search": "succeeded",
  "scrapecreators/facebook-profile": "succeeded",
  "scrapecreators/facebook-profile-posts": "succeeded",
  "scrapecreators/threads-user-posts": "succeeded",
  "scrapecreators/threads-search": "succeeded",
  "scrapecreators/pinterest-search": "succeeded",
  "scrapecreators/bluesky-profile": "succeeded",
  "scrapecreators/bluesky-user-posts": "succeeded",
  "scrapecreators/telegram-channel": "succeeded",
  "scrapecreators/telegram-channel-posts": "succeeded",
  "scrapecreators/google-company-ads": "succeeded",
  "scrapecreators/tiktok-shop-search": "succeeded",
  "scrapecreators/github-trending-repositories": "succeeded",
  "scrapecreators/spotify-search": "succeeded",
  "scrapecreators/tiktok-shop-product-reviews": "succeeded",
  "scrapecreators/tiktok-video-transcript": "succeeded",
  "scrapecreators/instagram-media-transcript": "succeeded",
  "scrapecreators/meta-ad-transcript": "succeeded",
  "scrapecreators/twitter-profile": "succeeded",
  "scrapecreators/twitter-search-posts": "succeeded",
  "scrapecreators/twitter-user-tweets": "succeeded",
  "scrapecreators/youtube-channel": "succeeded",
  "scrapecreators/youtube-search": "succeeded",
  "scrapecreators/youtube-video-transcript": "succeeded",
  "scrapecreators/reddit-search": "succeeded",
  "scrapecreators/instagram-profile": "succeeded",
  "scrapecreators/google-search": "succeeded",
  "scrapecreators/github-user": "succeeded",
  "scrapecreators/threads-profile": "succeeded",
  "scrapecreators/linkedin-profile": "succeeded",
  "scrapecreators/find-creator-emails": "succeeded",
  "scrapecreators/facebook-ad-library-search-ads": "succeeded",
  "tikhub/tiktok-web-fetch-user-profile-invalid-key": "credential_refused",
  "tikhub/tiktok-web-fetch-user-profile": "succeeded",
  "tikhub/tiktok-app-v3-fetch-one-video": "succeeded",
  "tikhub/tiktok-app-v3-fetch-video-comments": "succeeded",
  "tikhub/tiktok-app-v3-fetch-user-search-result": "succeeded",
  "tikhub/tiktok-app-v3-fetch-video-search-result": "succeeded",
  "tikhub/douyin-app-v3-handler-user-profile": "succeeded",
  "tikhub/douyin-app-v3-fetch-video-comments": "succeeded",
  "tikhub/weibo-app-fetch-search-all": "succeeded",
  "tikhub/zhihu-web-fetch-article-search-v3": "succeeded",
  "tikhub/zhihu-web-fetch-hot-list": "succeeded",
  "tikhub/instagram-v2-fetch-user-info": "succeeded",
  "tikhub/instagram-v2-fetch-user-posts": "succeeded",
  "tikhub/instagram-v2-fetch-user-reels": "succeeded",
  "tikhub/instagram-v1-fetch-post-by-url": "succeeded",
  "tikhub/instagram-v2-fetch-post-comments": "succeeded",
  "tikhub/instagram-v1-fetch-hashtag-posts": "succeeded",
  "tikhub/tiktok-app-v3-fetch-user-post-videos": "succeeded",
  "tikhub/youtube-web-v2-get-general-search-v2": "succeeded",
  "tikhub/youtube-web-get-channel-info": "succeeded",
  "tikhub/youtube-web-v2-get-channel-videos": "succeeded",
  "tikhub/youtube-web-v2-get-video-info": "succeeded",
  "tikhub/reddit-app-fetch-dynamic-search": "succeeded",
  "tikhub/reddit-app-fetch-subreddit-feed": "succeeded",
  "tikhub/twitter-web-fetch-user-profile-ok": "succeeded",
  "tikhub/twitter-web-fetch-user-post-tweet": "succeeded",
  "tikhub/twitter-web-fetch-search-timeline": "succeeded",
  "tikhub/twitter-web-fetch-tweet-detail": "succeeded",
  "tikhub/twitter-web-fetch-post-comments": "succeeded",
  "tikhub/linkedin-web-v2-get-user-profile": "succeeded",
  "tikhub/linkedin-web-v2-get-company-profile": "succeeded",
  "tikhub/linkedin-web-v2-get-company-posts": "succeeded",
  "tikhub/threads-web-fetch-user-info": "succeeded",
  "tikhub/threads-web-search-posts": "succeeded",
  "tikhub/telegram-web-fetch-channel-info": "succeeded",
  "tikhub/telegram-web-fetch-channel-posts": "succeeded",
  "tikhub/douyin-app-v3-fetch-user-post-videos": "succeeded",
  "tikhub/bilibili-app-fetch-user-videos": "succeeded",
  "tikhub/bilibili-app-fetch-video-comments": "succeeded",
  "tikhub/bilibili-web-fetch-general-search": "succeeded",
  "tikhub/xiaohongshu-app-v2-search-notes": "succeeded",
  "tikhub/xiaohongshu-app-v2-get-user-info": "succeeded",
  "tikhub/xiaohongshu-app-v2-get-note-comments": "succeeded",
  "tikhub/kuaishou-app-search-video-v2": "succeeded",
  "tikhub/zhihu-web-fetch-user-info": "succeeded",
  "tikhub/douyin-xingtu-search-kol-v2": "succeeded",
  "tikhub/douyin-xingtu-kol-audience-portrait-v1": "succeeded",
  "tikhub/xhs-pgy-blogger-list": "succeeded",
  "tikhub/xhs-pgy-blogger-detail": "succeeded",
  "tikhub/douyin-search-fetch-video-search-v1": "succeeded",
  "tikhub/douyin-web-fetch-one-video": "succeeded",
  "tikhub/bilibili-web-fetch-one-video": "succeeded",
  "tikhub/weibo-app-fetch-hot-search": "succeeded",
  // A spent balance is the account failing, and "Request failed. Please retry" is TikHub failing
  // to fetch: neither is an input to mend.
  "tikhub/twitter-web-fetch-user-profile": "credential_refused",
  "tikhub/tiktok-web-fetch-search-video": "provider_unavailable",
  "apify/actors-get-invalid-key": "credential_refused",
  "apify/store-get": "succeeded",
  "apify/actor-get": "succeeded",
  "apify/actors-runs-post": "succeeded",
  "apify/actors-runs-post-finished": "succeeded",
  "apify/actors-runs-post-usage": "succeeded",
  "apify/actors-runs-post-pay-per-event": "succeeded",
  "apify/actor-run-get": "succeeded",
  "apify/actor-run-dataset-items-get": "succeeded",
  "apify/actor-run-sync-get-dataset-items-post": "succeeded",
  "twitterapi-io/user-info-invalid-key": "credential_refused",
  "twitterapi-io/user-info": "succeeded",
  "twitterapi-io/user-last-tweets": "succeeded",
  "twitterapi-io/tweet-advanced-search": "succeeded",
  "twitterapi-io/tweets-by-ids": "no_result",
  "twitterapi-io/tweets-by-ids-ok": "succeeded",
  "twitterapi-io/tweet-replies": "succeeded",
  "twitterapi-io/user-search": "succeeded",
  "twitterapi-io/user-followers": "succeeded",
  "twitterapi-io/trends": "succeeded",
  "justoneapi/taobao-get-item-detail-v1-invalid-key": "credential_refused",
  "justoneapi/amazon-search-products-v1": "succeeded",
  "justoneapi/amazon-get-best-sellers-v1": "succeeded",
  "justoneapi/amazon-get-category-products-v1": "succeeded",
  "justoneapi/taobao-search-item-list-v1": "succeeded",
  "justoneapi/imdb-title-details-v1": "succeeded",
  "justoneapi/imdb-title-details-unknown-title": "succeeded",
  "justoneapi/reddit-search-v1": "succeeded",
  "justoneapi/twitter-search-v1": "succeeded",
  "justoneapi/douyin-hot-search-v1": "succeeded",
  "justoneapi/tiktok-get-user-detail-v1": "succeeded",
  "justoneapi/tiktok-search-post-v1": "succeeded",
  "justoneapi/instagram-get-user-detail-v1": "succeeded",
  "justoneapi/youtube-search-v1": "succeeded",
  "justoneapi/youtube-get-video-captions-v1": "succeeded",
  "justoneapi/xiaohongshu-search-note-v2": "succeeded",
  "justoneapi/douyin-search-video-v4": "succeeded",
  "justoneapi/douyin-get-video-detail-v2": "succeeded",
  "justoneapi/jd-search-item-list-v1": "succeeded",
  "justoneapi/instagram-get-user-posts-v1": "succeeded",
  "justoneapi/instagram-get-post-comments-v1": "succeeded",
  "justoneapi/instagram-get-post-detail-v1": "succeeded",
  "justoneapi/instagram-search-hashtag-posts-v1": "succeeded",
  "justoneapi/tiktok-get-post-detail-v1": "succeeded",
  "justoneapi/tiktok-get-post-comment-v1": "succeeded",
  "justoneapi/youtube-get-channel-videos-v1": "succeeded",
  "justoneapi/youtube-get-video-detail-v1": "succeeded",
  "justoneapi/youtube-get-video-comment-v1": "succeeded",
  "justoneapi/twitter-get-post-detail-v1": "succeeded",
  "justoneapi/twitter-get-post-comments-v1": "succeeded",
  "justoneapi/linkedin-get-company-detail-v1": "succeeded",
  "justoneapi/linkedin-get-user-detail-v1": "succeeded",
  "justoneapi/facebook-search-post-v1": "succeeded",
  "justoneapi/xiaohongshu-get-user-v3": "succeeded",
  "justoneapi/xiaohongshu-get-user-note-list-v4": "succeeded",
  "justoneapi/xiaohongshu-get-note-detail-v1": "succeeded",
  "justoneapi/xiaohongshu-get-note-comment-v2": "succeeded",
  "justoneapi/xiaohongshu-search-user-v2": "succeeded",
  "justoneapi/douyin-get-user-detail-v3": "succeeded",
  "justoneapi/douyin-get-user-video-list-v1": "succeeded",
  "justoneapi/douyin-get-video-comment-v1": "succeeded",
  "justoneapi/bilibili-get-video-detail-v2": "succeeded",
  "justoneapi/bilibili-search-video-v2": "succeeded",
  "justoneapi/bilibili-get-user-video-list-v2": "succeeded",
  "justoneapi/bilibili-get-video-comment-v2": "succeeded",
  "justoneapi/zhihu-search-v1": "succeeded",
  "justoneapi/zhihu-get-user-info-v1": "succeeded",
  "justoneapi/kuaishou-search-video-v2": "succeeded",
  "justoneapi/weibo-hot-search-v1": "succeeded",
  "justoneapi/weixin-get-account-basic-info-v1": "succeeded",
  "justoneapi/amazon-get-product-detail-v1": "succeeded",
  "justoneapi/amazon-get-product-top-reviews-v1": "succeeded",
  "justoneapi/tiktok-shop-search-products-v1": "succeeded",
  "justoneapi/1688-search-item-list-v2": "succeeded",
  "justoneapi/douyin-xingtu-search-v1": "succeeded",
  "justoneapi/douyin-xingtu-audience-v1": "succeeded",
  "justoneapi/xhs-pgy-blogger-list-v1": "succeeded",
  "justoneapi/xhs-pgy-blogger-detail-v1": "succeeded",
  "justoneapi/xhs-pgy-fans-profile-v1": "succeeded",
  "people-data-labs/person-enrich-invalid-key": "credential_refused",
  "people-data-labs/company-enrich": "succeeded",
  "people-data-labs/company-enrich-no-match": "no_result",
  "people-data-labs/person-enrich-no-match": "no_result",
  "people-data-labs/person-search": "succeeded",
  "people-data-labs/company-search": "succeeded",
  "people-data-labs/autocomplete": "succeeded",
  "people-data-labs/company-clean": "succeeded",
  "people-data-labs/location-clean": "succeeded",
  "people-data-labs/job-title-enrich": "succeeded",
  "people-data-labs/ip-enrich-hosting-provider": "provider_rejected",
  "birdeye/defi-price-invalid-key": "credential_refused",
  "birdeye/defi-price": "succeeded",
  "birdeye/defi-v3-ohlcv": "succeeded",
  "birdeye/defi-token-trending": "succeeded",
  "birdeye/defi-v3-token-holder": "succeeded",
  "birdeye/defi-networks": "succeeded",
  "birdeye/defi-price-bad-address": "provider_rejected",
  "birdeye/defi-multi-price-no-permission": "credential_refused",
  "dune/get-query-results-invalid-key": "credential_refused",
  "bright-data/scrape-progress-invalid-key": "credential_refused",
  "bright-data/list-scrapers": "succeeded",
  "bright-data/list-datasets": "succeeded",
  "bright-data/scrape-progress-no-snapshot": "provider_rejected",
  "bright-data/scrape": "succeeded",
  "bright-data/scrape-progress": "succeeded",
  "bright-data/download-scrape-snapshot": "succeeded",
  "bright-data/amazon-products-scrape": "succeeded",
  "bright-data/amazon-products-search-scrape": "succeeded",
  "bright-data/amazon-sellers-scrape": "succeeded",
  "bright-data/amazon-products-trigger": "succeeded",
  "helius/get-balance-invalid-key": "credential_refused",
  "alchemy/token-prices-by-symbol": "succeeded",
  "alchemy/ethereum-block-number": "succeeded",
  "alchemy/ethereum-get-balance": "succeeded",
  "alchemy/ethereum-get-balance-invalid-key": "credential_refused",
  "alchemy/token-prices-by-symbol-invalid-key": "credential_refused",
  "alchemy/token-prices-by-address": "succeeded",
  "alchemy/historical-token-prices": "succeeded",
  "alchemy/token-balances-by-wallet": "succeeded",
  "alchemy/tokens-by-wallet": "succeeded",
  "alchemy/nfts-by-wallet": "succeeded",
  "alchemy/ethereum-get-block-by-number": "succeeded",
  "alchemy/ethereum-get-token-balances": "succeeded",
  "alchemy/ethereum-get-token-metadata": "succeeded",
  "alchemy/ethereum-get-asset-transfers": "succeeded",
  "helius/wallet-balances-invalid-key": "credential_refused",
  "helius/get-balance": "succeeded",
  "helius/get-account-info": "succeeded",
  "helius/get-latest-blockhash": "succeeded",
  "helius/get-token-supply": "succeeded",
  "helius/get-signatures-for-address": "succeeded",
  "helius/get-asset": "succeeded",
  "helius/get-assets-by-owner": "succeeded",
  "helius/get-priority-fee-estimate": "succeeded",
  "helius/wallet-balances": "succeeded",
  "helius/wallet-history": "succeeded",
  "helius/wallet-transfers": "succeeded",
  "polymarket/search": "succeeded",
  "polymarket/search-no-result": "no_result",
  "polymarket/markets": "succeeded",
  "polymarket/market": "succeeded",
  "polymarket/market-no-result": "no_result",
  "polymarket/events": "succeeded",
  "polymarket/event": "succeeded",
  "polymarket/book": "succeeded",
  "polymarket/book-no-result": "no_result",
  "polymarket/price": "succeeded",
  "polymarket/midpoint": "succeeded",
  "polymarket/price-history": "succeeded",
  "polymarket-perps/tickers": "succeeded",
  "polymarket-perps/instruments": "succeeded",
  "polymarket-perps/book": "succeeded",
  "polymarket-perps/klines": "succeeded",
  "polymarket-perps/funding-history": "succeeded",
  "polymarket-perps/index": "succeeded",
  "polymarket-perps/index-no-result": "no_result",
  "polymarket-perps/leaderboard": "succeeded",
  "polymarket-perps/fees": "succeeded",
  "polymarket-perps/public-portfolio-no-result": "no_result",
  "polymarket-perps/registered": "succeeded",
  "apollo/match-person-invalid-key": "credential_refused",
  "apollo/enrich-organization-invalid-key": "credential_refused",
  "apollo/search-people-invalid-key": "credential_refused",
  "apollo/search-organizations-invalid-key": "credential_refused",
  "hunter/find-email": "succeeded",
  "hunter/find-email-no-result": "no_result",
  "hunter/find-email-invalid-key": "credential_refused",
  "findymail/find-email": "succeeded",
  "findymail/find-email-no-result": "no_result",
  "findymail/find-email-invalid-key": "credential_refused",
  "findymail/find-phone-no-result": "no_result",
  "findymail/find-phone-no-result-username": "no_result",
  "findymail/find-phone-invalid-key": "credential_refused",
  "hunter/verify-email": "succeeded",
  "hunter/verify-email-no-such-mailbox": "succeeded",
  "hunter/verify-email-invalid-key": "credential_refused",
  "findymail/verify-email": "succeeded",
  "findymail/verify-email-no-such-mailbox": "succeeded",
  "findymail/verify-email-invalid-key": "credential_refused",
  "fly/apps": "succeeded",
  "fly/apps-invalid-token": "credential_refused",
  "fly/apps-page": "succeeded",
  "fly/regions": "succeeded",
  "fly/placements": "succeeded",
  "fly/org-machines": "succeeded",
  "fly/org-volumes": "succeeded",
  "fly/postgres-clusters": "succeeded",
  "fly/postgres-plans": "succeeded",
  "fly/app": "succeeded",
  "fly/app-not-found": "provider_rejected",
  "fly/machines": "succeeded",
  "fly/machines-summary": "succeeded",
  "fly/machine": "succeeded",
  "fly/machine-events": "succeeded",
  "fly/machine-versions": "succeeded",
  "fly/machine-metadata": "succeeded",
  "fly/machine-processes": "succeeded",
  "fly/assign-ip": "succeeded",
  "fly/create-volume": "succeeded",
  "fly/volume": "succeeded",
  "fly/update-volume": "succeeded",
  "fly/extend-volume": "succeeded",
  "fly/create-volume-snapshot": "succeeded",
  "fly/volume-snapshots": "succeeded",
  "fly/delete-volume": "succeeded",
  "fly/create-acme-certificate": "succeeded",
  "fly/certificate": "succeeded",
  "fly/check-certificate": "succeeded",
  "fly/delete-certificate": "succeeded",
  "fly/create-machine": "succeeded",
  "fly/wait-machine": "succeeded",
  "fly/set-machine-metadata-value": "succeeded",
  "fly/machine-metadata-value": "succeeded",
  "fly/update-machine-metadata": "succeeded",
  "fly/delete-machine-metadata-value": "succeeded",
  "fly/create-machine-lease": "succeeded",
  "fly/machine-lease": "succeeded",
  "fly/exec-machine": "succeeded",
  "fly/cordon-machine": "succeeded",
  "fly/uncordon-machine": "succeeded",
  "fly/restart-machine": "succeeded",
  "fly/update-machine": "succeeded",
  "fly/stop-machine": "succeeded",
  "fly/wait-machine-stopped": "succeeded",
  "fly/start-machine": "succeeded",
  "fly/stop-machine-again": "succeeded",
  "fly/wait-machine-stopped-again": "succeeded",
  "fly/destroy-machine": "succeeded",
  "fly/release-ip": "succeeded",
  "fly/create-app": "succeeded",
  "fly/delete-app": "succeeded",
  "google-search-console/sites": "succeeded",
  "google-search-console/search-analytics": "succeeded",
  "google-search-console/search-analytics-no-result": "no_result",
  "google-search-console/search-analytics-forbidden-site": "provider_rejected",
  "google-search-console/search-analytics-invalid-token": "credential_refused",
  "google-search-console/url-inspection": "succeeded",
  "google-search-console/site": "succeeded",
  "google-search-console/sitemaps": "succeeded",
  "google-search-console/sitemap": "succeeded",
  "google-search-console/sitemap-not-found": "provider_rejected",
  "google-search-console/submit-sitemap": "succeeded",
  "google-search-console/delete-sitemap": "succeeded",
  "google-search-console/add-site": "succeeded",
  "google-search-console/remove-site": "succeeded",
  "canopyapi/product-invalid-key": "credential_refused",
  "canopyapi/product": "succeeded",
  "canopyapi/product-not-found": "no_result",
  "canopyapi/search": "succeeded",
  "canopyapi/deals": "succeeded",
  "canopyapi/autocomplete": "succeeded",
  "canopyapi/offers": "succeeded",
  "canopyapi/seller": "succeeded",
  "canopyapi/bestsellers": "succeeded",
  "canopyapi/sales": "succeeded",
  "canopyapi/stock": "succeeded",
  "canopyapi/variants": "succeeded",
  "canopyapi/gtin": "succeeded",
  "rainforestapi/product-invalid-key": "credential_refused",
  "rainforestapi/product": "succeeded",
  "rainforestapi/search": "succeeded",
  "rainforestapi/search-sorted": "succeeded",
  "rainforestapi/offers": "succeeded",
  "rainforestapi/offers-not-found": "no_result",
  "rainforestapi/bestsellers": "succeeded",
  "rainforestapi/bestsellers-url": "succeeded",
  "rainforestapi/autocomplete": "succeeded",
  "rainforestapi/stock-estimation": "succeeded",
  "rainforestapi/asin-to-gtin": "succeeded",
  "rainforestapi/also-bought": "succeeded",
  "rainforestapi/reviews-unavailable": "provider_unavailable",
  "rainforestapi/categories-payment-required": "provider_rejected",
};

// The misses that the provider charges for. Every other is free.
const BILLED_MISSES = new Set([
  "serper/search-no-result",
  "serper/maps-no-result",
  "serpapi/search-no-result",
  "dataforseo/search-volume-no-data",
  "dataforseo/keyword-ideas-no-result",
  "rainforestapi/offers-not-found",
]);

const fixtures = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
  .flatMap((provider) => {
    const directory = resolve(ROOT, provider.name, "fixtures");
    try {
      return readdirSync(directory)
        .filter((name) => name.endsWith(".json"))
        .map((name) => ({
          id: `${provider.name}/${name.replace(/\.json$/, "")}`,
          fixture: JSON.parse(
            readFileSync(resolve(directory, name), "utf8"),
          ) as Fixture,
        }));
    } catch {
      return [];
    }
  });

/** A recorded input as the operation's rules read it, which the operation has to take. */
function inputOf(operation: Operation, given: InputData): Input {
  const checked = validateInput(operation, given);
  if (checked.kind !== "valid")
    throw new Error(`Not an input: ${JSON.stringify(checked.fields)}`);
  return checked.input;
}

describe("recorded provider responses", () => {
  for (const { id, fixture } of fixtures) {
    const operation = catalog.operation(fixture.operation);

    test(`${id}: the definition builds the request that was recorded`, () => {
      const prepared = prepareRequest(
        catalog,
        fixture.operation,
        fixture.input,
      );
      expect(prepared.kind).toBe("prepared");
      if (prepared.kind !== "prepared") return;
      expect(prepared.request.method).toBe(fixture.request.method);
      // The same address, whatever way its query is written.
      const built = new URL(prepared.request.url);
      const recorded = new URL(fixture.request.url);
      expect(built.origin + built.pathname).toBe(
        recorded.origin + recorded.pathname,
      );
      expect([...built.searchParams].sort()).toEqual(
        [...recorded.searchParams].sort(),
      );
      expect(prepared.request.body).toEqual(
        fixture.request.body === undefined
          ? undefined
          : { kind: "json", value: fixture.request.body },
      );
      // The recording holds no credential, so nothing here may carry one either. The SEC alone
      // asks for a header that says who sends the request, and GitHub for the one that names the
      // version of its API.
      expect(Object.keys(prepared.request.headers).sort()).toEqual(
        id.startsWith("sec-edgar/") ||
          id.startsWith("crates-io/") ||
          id.startsWith("crossref/") ||
          id.startsWith("wikipedia/")
          ? ["accept", "user-agent"]
          : id.startsWith("github/")
            ? ["accept", "user-agent", "x-github-api-version"]
            : ["accept"],
      );
    });

    test(`${id}: the response is read as the provider meant it`, () => {
      if (operation === undefined) throw new Error("Unknown operation");
      const headers = Object.fromEntries(
        Object.entries(fixture.response.headers).map(([name, value]) => [
          name.toLowerCase(),
          value,
        ]),
      );
      const read = classify(operation, inputOf(operation, fixture.input), {
        status: fixture.response.status,
        headers,
        body: fixture.response.body,
      });
      const kind = read.kind === "failed" ? read.error : read.kind;
      expect(kind).toBe(EXPECTED[id]);
      if (read.kind === "no_result")
        expect(read.billed).toBe(BILLED_MISSES.has(id));
      if (read.kind === "succeeded")
        expect(outputProblems(operation, fixture.response.body)).toEqual([]);
    });
  }

  // What Serper took, as the response says, is what the call is metered at, and never more than
  // what was held for it from the input. The recordings show what each operation took.
  describe("what Serper took", () => {
    const TOOK: Record<string, number> = {
      "serper/search": 1,
      "serper/search-num-20": 1,
      "serper/search-num-100": 1,
      "serper/search-no-result": 1,
      "serper/maps": 3,
      "serper/maps-no-result": 3,
      "serper/images": 1,
      "serper/videos": 1,
      "serper/news": 1,
      "serper/places": 1,
      "serper/shopping": 2,
      "serper/scholar": 1,
      "serper/patents": 1,
      "serper/autocomplete": 1,
      "serper/reviews": 1,
      "serper/lens": 3,
      "serper/scrape-page": 2,
    };
    for (const [id, took] of Object.entries(TOOK)) {
      test(`${id}: ${took} credits, within what was held`, () => {
        const found = fixtures.find((entry) => entry.id === id);
        if (found === undefined) throw new Error(`No fixture ${id}`);
        const { fixture } = found;
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        expect(used).toEqual({
          kind: "metered",
          called: true,
          meters: { credits: took },
        });
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: { credits: took },
        });
      });
    }

    test("a refused key took nothing", () => {
      const found = fixtures.find(
        (entry) => entry.id === "serper/search-invalid-key",
      );
      const operation = namedOperation("serper/search");
      if (found === undefined || operation === undefined)
        throw new Error("Missing");
      expect(
        usageOf(operation, inputOf(operation, found.fixture.input), {
          status: found.fixture.response.status,
          headers: {},
          body: found.fixture.response.body,
        }),
      ).toEqual({ kind: "metered", called: false, meters: {} });
    });
  });

  // Tavily says what a call took only when it is asked to, so what a call is metered at is worked
  // out from the request and the answer. The recordings were asked, and Tavily keeps the fractions
  // of a credit and says a whole one when they add up, so what it said is the whole number on
  // either side of what is counted, and a hold is never less than what is counted.
  describe("what Tavily took", () => {
    const RECORDED = [
      "tavily/search-credits",
      "tavily/search-advanced-credits",
      "tavily/extract-five-credits",
      "tavily/extract-five-advanced-credits",
      "tavily/map",
      "tavily/map-instructions",
      "tavily/crawl",
    ];
    for (const id of RECORDED) {
      test(`${id}: what Tavily said is next to what is counted`, () => {
        const found = fixtures.find((entry) => entry.id === id);
        if (found === undefined) throw new Error(`No fixture ${id}`);
        const { fixture } = found;
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        const counted = used.meters.credits ?? 0;
        const said = Number(at(fixture.response.body, "usage", "credits"));
        expect(said).toBeGreaterThanOrEqual(Math.floor(counted));
        expect(said).toBeLessThanOrEqual(Math.ceil(counted));
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits).toBeGreaterThanOrEqual(counted);
      });
    }
  });

  // Exa says in `costDollars.total` what a call charged, and that is what it is metered at, in
  // millionths of a dollar and never above what was held from the input. A search that finds
  // nothing charged nothing.
  describe("what Exa charged", () => {
    const RECORDED = [
      "exa/search",
      "exa/search-20-results",
      "exa/search-contents",
      "exa/search-no-result",
      "exa/find-similar",
      "exa/contents",
      "exa/answer",
      "exa/create-agent-run",
    ];
    for (const id of RECORDED) {
      test(`${id}: what it charged, within what was held`, () => {
        const found = fixtures.find((entry) => entry.id === id);
        if (found === undefined) throw new Error(`No fixture ${id}`);
        const { fixture } = found;
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const dollars = Number(
          at(fixture.response.body, "costDollars", "total"),
        );
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.micro_usd).toBe(Math.round(dollars * 1_000_000));
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.micro_usd).toBeGreaterThanOrEqual(
          used.meters.micro_usd ?? 0,
        );
      });
    }
  });

  // An agent run is charged when it is created, at the price of its effort, which Exa says in
  // `costDollars` then. `auto` and `ultra` are charged as they run, so what they come to is not
  // known: a run of either, or of none (which is `auto`), is not bounded and a deployment's
  // account does not serve it. Reading a run, which has an id, costs nothing.
  describe("an agent run of Exa", () => {
    test("is held at the price of its effort, and not at all without a fixed one", () => {
      const create = namedOperation("exa/create-agent-run");
      if (create === undefined) throw new Error("Unknown operation");
      const asked = (effort?: string) =>
        inputOf(create, {
          body: { query: "a question", ...(effort ? { effort } : {}) },
        });
      expect(boundsOf(create, asked("minimal"))).toEqual({
        kind: "bounded",
        meters: { micro_usd: 12_000 },
      });
      expect(boundsOf(create, asked("xhigh"))).toEqual({
        kind: "bounded",
        meters: { micro_usd: 1_000_000 },
      });
      for (const effort of ["auto", "ultra", undefined])
        expect(boundsOf(create, asked(effort)).kind).toBe("unbounded");
    });

    test("is read for nothing", () => {
      const read = namedOperation("exa/get-agent-run");
      if (read === undefined) throw new Error("Unknown operation");
      expect(
        boundsOf(read, inputOf(read, { path: { id: "agent_run_x" } })),
      ).toEqual({
        kind: "bounded",
        meters: {},
      });
    });
  });

  // Firecrawl says what a scrape and a search took in `creditsUsed`, and that is what they are metered
  // at, within what was held from the input. A map is a credit. A crawl and a batch scrape say what
  // they took only in the status read later, so they are held and charged when they are started, for
  // the pages they can come to, and the recorded status says that is what they took. A crawl with no
  // `limit` is not bounded and is not served from a deployment's account.
  describe("what Firecrawl took", () => {
    const TOOK: Record<string, number> = {
      "firecrawl/scrape": 1,
      "firecrawl/scrape-formats": 1,
      "firecrawl/search": 2,
      "firecrawl/search-scraped": 4,
      "firecrawl/search-no-result": 0,
      "firecrawl/map": 1,
    };
    for (const [id, took] of Object.entries(TOOK)) {
      test(`${id}: ${took} credits, within what was held`, () => {
        const found = fixtures.find((entry) => entry.id === id);
        if (found === undefined) throw new Error(`No fixture ${id}`);
        const { fixture } = found;
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(took);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits).toBeGreaterThanOrEqual(took);
      });
    }

    for (const [started, status] of [
      ["firecrawl/crawl", "firecrawl/crawl-status"],
      ["firecrawl/batch-scrape", "firecrawl/batch-scrape-status"],
    ] as const) {
      test(`${started}: held and charged as many credits as the status says it took`, () => {
        const create = fixtures.find((entry) => entry.id === started);
        const read = fixtures.find((entry) => entry.id === status);
        if (create === undefined || read === undefined)
          throw new Error("No fixture");
        const operation = catalog.operation(create.fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, create.fixture.input);
        const took = Number(at(read.fixture.response.body, "creditsUsed"));
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: { credits: took },
        });
        const used = usageOf(operation, input, {
          status: create.fixture.response.status,
          headers: {},
          body: create.fixture.response.body,
        });
        expect(used).toEqual({
          kind: "metered",
          called: true,
          meters: { credits: took },
        });
      });
    }

    test("a crawl with no limit is not bounded, and reading one costs nothing", () => {
      const create = fixtures.find((entry) => entry.id === "firecrawl/crawl");
      const read = fixtures.find(
        (entry) => entry.id === "firecrawl/crawl-status",
      );
      if (create === undefined || read === undefined)
        throw new Error("No fixture");
      const crawl = catalog.operation(create.fixture.operation);
      const status = catalog.operation(read.fixture.operation);
      if (crawl === undefined || status === undefined)
        throw new Error("Unknown operation");
      const unlimited = inputOf(crawl, {
        body: { url: "https://docs.firecrawl.dev" },
      });
      expect(boundsOf(crawl, unlimited).kind).toBe("unbounded");
      expect(boundsOf(status, inputOf(status, read.fixture.input))).toEqual({
        kind: "bounded",
        meters: {},
      });
    });
  });

  // Scrape Creators says what a call charged in `credits_charged`, and that is what it is metered
  // at, within the 10 credits held for any call.
  describe("what Scrape Creators charged", () => {
    for (const { id, fixture } of fixtures.filter(
      (entry) =>
        entry.id.startsWith("scrapecreators/") &&
        entry.fixture.response.status === 200,
    )) {
      test(`${id}: what it charged, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits).toBe(
          Number(at(fixture.response.body, "credits_charged")),
        );
        expect(used.meters.credits).toBe(
          id === "scrapecreators/find-creator-emails" ? 10 : 1,
        );
        // What is held is the most an operation is known to take: what a recording was charged,
        // and ten, the most any is known to take, for one that was not recorded.
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: { credits: used.meters.credits },
        });
      });
    }
  });

  // People Data Labs says what a call spent in `x-call-credits-spent`, and that is what it is metered
  // at, within what was held: a credit for each record asked for. The cleaners and the autocomplete
  // have no such header and are free.
  describe("what People Data Labs spent", () => {
    for (const { id, fixture } of fixtures.filter(
      (entry) =>
        entry.id.startsWith("people-data-labs/") &&
        entry.fixture.response.status !== 401,
    )) {
      test(`${id}: what it spent, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const said = fixture.response.headers["x-call-credits-spent"];
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(
          said === undefined ? 0 : Number(said),
        );
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(
          Number(said ?? 0),
        );
      });
    }

    test("a search holds a credit for each record it asks for", () => {
      const found = fixtures.find(
        (entry) => entry.id === "people-data-labs/person-search",
      );
      if (found === undefined) throw new Error("No fixture");
      const operation = catalog.operation(found.fixture.operation);
      if (operation === undefined) throw new Error("Unknown operation");
      expect(
        boundsOf(operation, inputOf(operation, found.fixture.input)),
      ).toEqual({ kind: "bounded", meters: { credits: 2 } });
    });
  });

  // DataForSEO says what a request cost in `cost`, in dollars, and that is what it is metered at, in
  // millionths of a dollar and within what is held for each task. A task that is read by its id says
  // what it cost to post again, which was charged then, so reading it is metered with nothing.
  describe("what DataForSEO charged", () => {
    for (const { id, fixture } of fixtures.filter(
      (entry) =>
        entry.id.startsWith("dataforseo/") &&
        entry.fixture.response.status === 200,
    )) {
      test(`${id}: what it charged, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const dollars = Number(at(fixture.response.body, "cost"));
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        const read = fixture.operation.includes("task_get");
        expect(used.meters.micro_usd ?? 0).toBe(
          read ? 0 : Math.round(dollars * 1_000_000),
        );
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.micro_usd ?? 0).toBeGreaterThanOrEqual(
          used.meters.micro_usd ?? 0,
        );
      });
    }
  });

  // CoinGecko's answers do not say what they took: a call is a credit when CoinGecko answers it, and
  // none when it does not.
  describe("what CoinGecko took", () => {
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("coingecko/"),
    )) {
      test(`${id}: a credit when answered, none when refused`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(
          fixture.response.status === 200 ? 1 : 0,
        );
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: { credits: 1 },
        });
      });
    }
  });

  // TwitterAPI.io does not say what a call cost: it is worked out by its pricing, 15 credits for each
  // tweet, 18 for a profile and 3 for each follower of a short page, and at least 15 for a call.
  describe("what TwitterAPI.io charges", () => {
    const CHARGED: Record<string, number> = {
      "twitterapi-io/tweet-advanced-search": 45,
      "twitterapi-io/tweets-by-ids": 15,
      "twitterapi-io/tweets-by-ids-ok": 15,
      "twitterapi-io/tweet-replies": 15,
      "twitterapi-io/user-followers": 15,
      "twitterapi-io/user-info": 18,
      "twitterapi-io/user-last-tweets": 45,
      "twitterapi-io/user-search": 54,
      "twitterapi-io/trends": 45,
      "twitterapi-io/user-info-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("twitterapi-io/"),
    )) {
      test(`${id}: what it charges`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (CHARGED[id] === undefined) throw new Error("Not expected");
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(CHARGED[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(CHARGED[id]);
      });
    }
  });

  // Birdeye does not say what a call took. An endpoint of one price is metered at the compute units
  // its page gives, when it succeeds, and one whose price depends on what is asked is not metered.
  describe("what Birdeye took", () => {
    const TOOK: Record<string, number> = {
      "birdeye/defi-networks": 1,
      "birdeye/defi-price": 3,
      "birdeye/defi-token-trending": 30,
      "birdeye/defi-v3-token-holder": 30,
      "birdeye/defi-price-bad-address": 0,
      "birdeye/defi-price-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("birdeye/"),
    )) {
      test(`${id}: what it took`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (TOOK[id] === undefined) {
          // Candles and batches cost by what is asked, and are not metered.
          expect(used.kind).toBe("unmetered");
          return;
        }
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.cu ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.cu ?? 0).toBeGreaterThanOrEqual(TOOK[id]);
      });
    }
  });

  // Helius does not say what a call took: a standard RPC call is a credit, a DAS call ten and a
  // Wallet API call a hundred, when the answer is not an error.
  describe("what Helius took", () => {
    const TOOK: Record<string, number> = {
      "helius/get-account-info": 1,
      "helius/get-balance": 1,
      "helius/get-latest-blockhash": 1,
      "helius/get-priority-fee-estimate": 1,
      "helius/get-signatures-for-address": 1,
      "helius/get-token-supply": 1,
      "helius/get-asset": 10,
      "helius/get-assets-by-owner": 10,
      "helius/wallet-balances": 100,
      "helius/wallet-history": 100,
      "helius/wallet-transfers": 100,
      "helius/get-balance-invalid-key": 0,
      "helius/wallet-balances-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("helius/"),
    )) {
      test(`${id}: what it took`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }
  });

  // Alchemy does not say what a call took: each method is the compute units its page gives, the same
  // on every chain, when the answer is not an error; and the transfers of a wallet are 480 for each
  // network the request names.
  describe("what Alchemy took", () => {
    const TOOK: Record<string, number> = {
      "alchemy/ethereum-block-number": 10,
      "alchemy/ethereum-get-balance": 20,
      "alchemy/ethereum-get-block-by-number": 20,
      "alchemy/ethereum-get-token-balances": 20,
      "alchemy/ethereum-get-token-metadata": 10,
      "alchemy/ethereum-get-asset-transfers": 120,
      "alchemy/historical-token-prices": 40,
      "alchemy/token-prices-by-address": 40,
      "alchemy/token-prices-by-symbol": 40,
      "alchemy/tokens-by-wallet": 360,
      "alchemy/token-balances-by-wallet": 200,
      "alchemy/nfts-by-wallet": 1_000,
      "alchemy/ethereum-get-balance-invalid-key": 0,
      "alchemy/token-prices-by-symbol-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("alchemy/"),
    )) {
      test(`${id}: what it took`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.cu ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.cu ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }

    test("the transfers of a wallet hold 480 for each network", () => {
      const operation = catalog.operation(
        "POST api.g.alchemy.com/data/v1/transfers/by-address",
      );
      if (operation === undefined) throw new Error("Unknown operation");
      const input = inputOf(operation, {
        body: {
          address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
          category: ["erc20"],
          networks: ["eth-mainnet", "base-mainnet", "opt-mainnet"],
        },
      });
      expect(boundsOf(operation, input)).toEqual({
        kind: "bounded",
        meters: { cu: 1_440 },
      });
    });
  });

  // TikHub does not say what a call charged, only whether it did: a call that succeeds is charged its
  // endpoint's price, which TikHub lists (providers/tikhub/costs.json) and which a call of the
  // weibo hot search was seen to take from the account's balance, $0.001.
  describe("what TikHub charged", () => {
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("tikhub/"),
    )) {
      test(`${id}: charged when it succeeded, not when it was refused`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        const path = fixture.operation.replace(
          /^(GET|POST) api\.tikhub\.io/,
          "",
        );
        const expected = (tikhubCosts as Record<string, number>)[path] ?? 1_000;
        expect(used.meters.micro_usd ?? 0).toBe(
          fixture.response.status === 200 ? expected : 0,
        );
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: { micro_usd: expected },
        });
      });
    }
  });

  // Bright Data charges by the record. A run that answers with its records is charged them, and one
  // that is only started (a 202 with a snapshot, as the recorded run of a profile was, or a task) is
  // charged what it is asked for: a record for each input, or `limit_per_input` for each. A run
  // that discovers and has no limit is not bounded.
  describe("what Bright Data charged", () => {
    const scrape = (name: string) => {
      const operation = catalog.operation(name);
      if (operation === undefined) throw new Error("Unknown operation");
      return operation;
    };
    const PROFILES =
      "POST api.brightdata.com/datasets/v3/scrape?dataset_id=gd_l1vikfch901nx3by4&format=json";
    const DISCOVER =
      "POST api.brightdata.com/datasets/v3/scrape?dataset_id=gd_m8d03he47z8nwb5xc&format=json";

    test("the recorded run, started and not yet collected, is not charged when it starts", () => {
      const found = fixtures.find((entry) => entry.id === "bright-data/scrape");
      if (found === undefined) throw new Error("No fixture");
      const operation = scrape(found.fixture.operation);
      const input = inputOf(operation, found.fixture.input);
      const used = usageOf(operation, input, {
        status: found.fixture.response.status,
        headers: {},
        body: found.fixture.response.body,
      });
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters.records).toBe(0);
      expect(boundsOf(operation, input)).toEqual({
        kind: "bounded",
        meters: { records: 100 },
      });
    });

    test("the records of a snapshot are charged when it is downloaded, without the ones that are errors", () => {
      const found = fixtures.find(
        (entry) => entry.id === "bright-data/download-scrape-snapshot",
      );
      if (found === undefined) throw new Error("No fixture");
      const operation = scrape(found.fixture.operation);
      const input = inputOf(operation, found.fixture.input);
      expect(
        usageOf(operation, input, {
          status: found.fixture.response.status,
          headers: {},
          body: found.fixture.response.body,
        }),
      ).toMatchObject({ kind: "metered", meters: { records: 1 } });
      expect(
        usageOf(operation, input, {
          status: 200,
          headers: {},
          body: [
            { id: 1 },
            { error_code: "dead_page", input: {} },
            { timestamp: "2026-11-17T00:00:00Z", input: {} },
          ],
        }),
      ).toMatchObject({ kind: "metered", meters: { records: 1 } });
      expect(
        usageOf(operation, input, {
          status: 200,
          headers: {},
          body: { status: "running", message: "not ready" },
        }),
      ).toMatchObject({ kind: "metered", meters: { records: 0 } });
      expect(boundsOf(operation, input)).toEqual({
        kind: "bounded",
        meters: { records: 1000 },
      });
    });

    test("recorded Amazon product/search scrapes meter exact records, trigger submits meter 0, and blocked error records classify as provider_unavailable", () => {
      const prod = fixtures.find(
        (entry) => entry.id === "bright-data/amazon-products-scrape",
      );
      const prodTrigger = fixtures.find(
        (entry) => entry.id === "bright-data/amazon-products-trigger",
      );
      const search = fixtures.find(
        (entry) => entry.id === "bright-data/amazon-products-search-scrape",
      );
      const dfsAsin = fixtures.find(
        (entry) => entry.id === "dataforseo/amazon-asin",
      );
      if (
        prod === undefined ||
        prodTrigger === undefined ||
        search === undefined ||
        dfsAsin === undefined
      )
        throw new Error("Missing Amazon fixtures");
      const prodOp = namedOperation(
        "bright-data/amazon-products-collect-by-url",
      );
      const searchOp = namedOperation(
        "bright-data/amazon-products-search-collect-by-url",
      );
      if (prodOp === undefined || searchOp === undefined)
        throw new Error("Missing Bright Data Amazon operations");

      const triggerInput = inputOf(prodOp, prodTrigger.fixture.input);
      expect(
        usageOf(prodOp, triggerInput, {
          status: prodTrigger.fixture.response.status,
          headers: {},
          body: prodTrigger.fixture.response.body,
        }),
      ).toEqual({ kind: "metered", called: true, meters: { records: 0 } });
      expect(
        classify(prodOp, triggerInput, {
          status: prodTrigger.fixture.response.status,
          headers: {},
          body: prodTrigger.fixture.response.body,
        }),
      ).toEqual({ kind: "succeeded" });

      const prodInput = inputOf(
        prodOp,
        prod.fixture.input.body === undefined
          ? {}
          : { body: prod.fixture.input.body },
      );
      expect(
        usageOf(prodOp, prodInput, {
          status: prod.fixture.response.status,
          headers: {},
          body: prod.fixture.response.body,
        }),
      ).toEqual({ kind: "metered", called: true, meters: { records: 1 } });
      expect(
        classify(prodOp, prodInput, {
          status: 200,
          headers: {},
          body: [
            {
              timestamp: "2026-12-03T08:52:15.266Z",
              input: { url: "https://www.amazon.com/dp/B073JYC4XM" },
              error: "Blocked",
              error_code: "blocked",
            },
          ],
        }),
      ).toEqual({ kind: "failed", error: "provider_unavailable" });

      const searchInput = inputOf(
        searchOp,
        search.fixture.input.body === undefined
          ? {}
          : { body: search.fixture.input.body },
      );
      expect(
        usageOf(searchOp, searchInput, {
          status: search.fixture.response.status,
          headers: {},
          body: search.fixture.response.body,
        }),
      ).toEqual({ kind: "metered", called: true, meters: { records: 3 } });
      expect(boundsOf(searchOp, searchInput)).toEqual({
        kind: "bounded",
        meters: { records: 5 },
      });

      const dfsOp = scrape(dfsAsin.fixture.operation);
      const dfsInput = inputOf(dfsOp, dfsAsin.fixture.input);
      expect(
        usageOf(dfsOp, dfsInput, {
          status: dfsAsin.fixture.response.status,
          headers: {},
          body: dfsAsin.fixture.response.body,
        }),
      ).toEqual({
        kind: "metered",
        called: true,
        meters: { micro_usd: 5_000 },
      });
    });

    test("a run that answers with its records is charged them, and a refusal is not", () => {
      const operation = scrape(PROFILES);
      const input = inputOf(operation, {
        body: { input: [{ url: "https://www.instagram.com/instagram/" }] },
      });
      const records = [{ id: 1 }, { id: 2 }, { id: 3 }];
      expect(
        usageOf(operation, input, { status: 200, headers: {}, body: records }),
      ).toMatchObject({ kind: "metered", meters: { records: 3 } });
      expect(
        usageOf(operation, input, {
          status: 400,
          headers: {},
          body: { error: "no" },
        }),
      ).toMatchObject({ kind: "metered", meters: {} });
    });

    test("a collection that discovers, started with trigger-collection, is not bounded without a limit", () => {
      const operation = scrape("POST api.brightdata.com/datasets/v3/trigger");
      const keywords = [{ keyword: "ada" }];
      expect(
        boundsOf(
          operation,
          inputOf(operation, {
            query: {
              dataset_id: "gd_m8d03he47z8nwb5xc",
              format: "json",
              type: "discover_new",
              discover_by: "keyword",
            },
            body: { input: keywords },
          }),
        ),
      ).toEqual({ kind: "unbounded", meters: ["records"] });
    });

    test("a discovery is bounded by its limit and is not bounded without one", () => {
      const operation = scrape(DISCOVER);
      const keywords = [
        { url: "https://www.linkedin.com/in/jane-doe-example" },
      ];
      expect(
        boundsOf(operation, inputOf(operation, { body: { input: keywords } })),
      ).toEqual({ kind: "unbounded", meters: ["records"] });
      expect(
        boundsOf(
          operation,
          inputOf(operation, {
            body: { input: keywords, limit_per_input: 5 },
          }),
        ),
      ).toEqual({ kind: "bounded", meters: { records: 5 } });
    });
  });

  // Apify says what a run cost in the run that starting it answers with. A run that has ended is
  // charged that, and one that has not is charged the most it may cost, which the start must say; a
  // run with no such limit is not bounded. An Actor that charges by event is charged the events at
  // their prices (the recorded run of one found no profile, so its events are counted here as if it
  // had found three and an add-on).
  describe("what Apify charged", () => {
    const start = (id: string) => {
      const found = fixtures.find((entry) => entry.id === id);
      if (found === undefined) throw new Error("No fixture");
      const operation = catalog.operation(found.fixture.operation);
      if (operation === undefined) throw new Error("Unknown operation");
      return {
        operation,
        input: inputOf(operation, found.fixture.input),
        response: {
          status: found.fixture.response.status,
          headers: {},
          body: found.fixture.response.body,
        },
      };
    };

    test("a run that has ended is charged what it used, within the most it was allowed", () => {
      const run = start("apify/actors-runs-post-usage");
      const used = usageOf(run.operation, run.input, run.response);
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters.micro_usd).toBe(4_686);
      expect(boundsOf(run.operation, run.input)).toEqual({
        kind: "bounded",
        meters: { micro_usd: 50_000 },
      });
    });

    test("a run that had not ended is charged the most it may cost", () => {
      const run = start("apify/actors-runs-post-finished");
      const running = {
        ...run.response,
        body: {
          data: {
            ...(run.response.body as { data: object }).data,
            status: "RUNNING",
          },
        },
      };
      const used = usageOf(run.operation, run.input, running);
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters.micro_usd).toBe(10_000);
    });

    test("an Actor that charges by event is charged its events at their prices", () => {
      const run = start("apify/actors-runs-post-pay-per-event");
      const data = (run.response.body as { data: Record<string, unknown> })
        .data;
      const used = usageOf(run.operation, run.input, {
        ...run.response,
        body: {
          data: {
            ...data,
            chargedEventCounts: { profile: 3, "about-account": 1 },
          },
        },
      });
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters.micro_usd).toBe(14_800);
    });

    test("a run with no limit on what it may cost is not bounded", () => {
      const run = start("apify/actors-runs-post");
      expect(boundsOf(run.operation, run.input)).toEqual({
        kind: "unbounded",
        meters: ["micro_usd"],
      });
    });
  });

  // Just One API does not say what a request cost. Each has the price that the console lists, in
  // hundredths of a yuan, and is charged it when `code` is 0: an answer with any other code is not
  // billed, as its table of codes says.
  describe("what Just One API charged", () => {
    const CHARGED: Record<string, number> = {
      "justoneapi/amazon-search-products-v1": 10,
      "justoneapi/amazon-get-best-sellers-v1": 10,
      "justoneapi/amazon-get-category-products-v1": 10,
      "justoneapi/taobao-search-item-list-v1": 20,
      "justoneapi/imdb-title-details-v1": 5,
      "justoneapi/imdb-title-details-unknown-title": 5,
      "justoneapi/reddit-search-v1": 10,
      "justoneapi/twitter-search-v1": 10,
      "justoneapi/douyin-hot-search-v1": 20,
      "justoneapi/tiktok-get-user-detail-v1": 10,
      "justoneapi/tiktok-search-post-v1": 10,
      "justoneapi/instagram-get-user-detail-v1": 10,
      "justoneapi/youtube-search-v1": 10,
      "justoneapi/youtube-get-video-captions-v1": 10,
      "justoneapi/xiaohongshu-search-note-v2": 15,
      "justoneapi/douyin-search-video-v4": 10,
      "justoneapi/douyin-get-video-detail-v2": 10,
      "justoneapi/jd-search-item-list-v1": 15,
      "justoneapi/instagram-get-user-posts-v1": 10,
      "justoneapi/instagram-get-post-comments-v1": 10,
      "justoneapi/instagram-get-post-detail-v1": 10,
      "justoneapi/instagram-search-hashtag-posts-v1": 10,
      "justoneapi/tiktok-get-post-detail-v1": 10,
      "justoneapi/tiktok-get-post-comment-v1": 10,
      "justoneapi/youtube-get-channel-videos-v1": 10,
      "justoneapi/youtube-get-video-detail-v1": 10,
      "justoneapi/youtube-get-video-comment-v1": 10,
      "justoneapi/twitter-get-post-detail-v1": 10,
      "justoneapi/twitter-get-post-comments-v1": 10,
      "justoneapi/linkedin-get-company-detail-v1": 20,
      "justoneapi/linkedin-get-user-detail-v1": 20,
      "justoneapi/facebook-search-post-v1": 20,
      "justoneapi/xiaohongshu-get-user-v3": 15,
      "justoneapi/xiaohongshu-get-user-note-list-v4": 15,
      "justoneapi/xiaohongshu-get-note-detail-v1": 15,
      "justoneapi/xiaohongshu-get-note-comment-v2": 15,
      "justoneapi/xiaohongshu-search-user-v2": 15,
      "justoneapi/douyin-get-user-detail-v3": 10,
      "justoneapi/douyin-get-user-video-list-v1": 10,
      "justoneapi/douyin-get-video-comment-v1": 10,
      "justoneapi/bilibili-get-video-detail-v2": 10,
      "justoneapi/bilibili-search-video-v2": 10,
      "justoneapi/bilibili-get-user-video-list-v2": 10,
      "justoneapi/bilibili-get-video-comment-v2": 10,
      "justoneapi/zhihu-search-v1": 20,
      "justoneapi/zhihu-get-user-info-v1": 10,
      "justoneapi/kuaishou-search-video-v2": 10,
      "justoneapi/weibo-hot-search-v1": 10,
      "justoneapi/weixin-get-account-basic-info-v1": 100,
      "justoneapi/amazon-get-product-detail-v1": 10,
      "justoneapi/amazon-get-product-top-reviews-v1": 10,
      "justoneapi/tiktok-shop-search-products-v1": 10,
      "justoneapi/1688-search-item-list-v2": 10,
      "justoneapi/douyin-xingtu-search-v1": 50,
      "justoneapi/douyin-xingtu-audience-v1": 15,
      "justoneapi/xhs-pgy-blogger-list-v1": 50,
      "justoneapi/xhs-pgy-blogger-detail-v1": 15,
      "justoneapi/xhs-pgy-fans-profile-v1": 15,
      "justoneapi/taobao-get-item-detail-v1-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("justoneapi/"),
    )) {
      test(`${id}: what it charged`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.fen ?? 0).toBe(CHARGED[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.fen ?? 0).toBeGreaterThanOrEqual(CHARGED[id] ?? 0);
      });
    }
  });

  // Jina Reader says what a read took in the answer: the tokens of the content. A read is charged
  // that, and the most it may take is the `tokenBudget` that it gives, or the tokens of a very long
  // page when it gives none.
  describe("what Jina Reader took", () => {
    const read = (id: string, extra: Record<string, Json> = {}) => {
      const found = fixtures.find((entry) => entry.id === id);
      if (found === undefined) throw new Error("No fixture");
      const operation = catalog.operation(found.fixture.operation);
      if (operation === undefined) throw new Error("Unknown operation");
      const input = inputOf(operation, {
        body: {
          ...(found.fixture.input.body as Record<string, Json>),
          ...extra,
        },
      });
      return {
        operation,
        input,
        response: {
          status: found.fixture.response.status,
          headers: {},
          body: found.fixture.response.body,
        },
      };
    };

    test("a read is charged the tokens of what it returned", () => {
      const run = read("jina-reader/read");
      const used = usageOf(run.operation, run.input, run.response);
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters.tokens).toBe(341);
    });

    test("a read may take its token budget, or a very long page's tokens", () => {
      const budgeted = read("jina-reader/read", { tokenBudget: 5000 });
      expect(boundsOf(budgeted.operation, budgeted.input)).toEqual({
        kind: "bounded",
        meters: { tokens: 5000 },
      });
      const open = read("jina-reader/read");
      expect(boundsOf(open.operation, open.input)).toEqual({
        kind: "bounded",
        meters: { tokens: 200_000 },
      });
    });

    test("search, embed, rerank and classify meter reported tokens within held bounds", () => {
      const cases: readonly [string, number][] = [
        ["jina-reader/search", 10_000],
        ["jina-reader/search-content", 10_000],
        ["jina-reader/embed", 33],
        ["jina-reader/rerank", 180],
        ["jina-reader/classify", 23],
      ];
      for (const [id, expected] of cases) {
        const run = read(id);
        const used = usageOf(run.operation, run.input, run.response);
        if (used.kind !== "metered") throw new Error(`${id}: not metered`);
        expect(used.meters.tokens, id).toBe(expected);
        const held = boundsOf(run.operation, run.input);
        if (held.kind !== "bounded") throw new Error(`${id}: not bounded`);
        expect(held.meters.tokens, id).toBeGreaterThanOrEqual(expected);
      }
      const noContent = read("jina-reader/search");
      expect(boundsOf(noContent.operation, noContent.input)).toEqual({
        kind: "bounded",
        meters: { tokens: 10_000 },
      });
      const miss = read("jina-reader/search-no-result");
      const missUsed = usageOf(miss.operation, miss.input, miss.response);
      if (missUsed.kind !== "metered") throw new Error("Not metered");
      expect(missUsed.called).toBe(false);
      expect(missUsed.meters).toEqual({});
    });

    test("transcribe meters prompt and completion tokens separately within bounds", () => {
      const run = read("jina-reader/transcribe");
      const used = usageOf(run.operation, run.input, run.response);
      if (used.kind !== "metered") throw new Error("Not metered");
      expect(used.meters).toEqual({
        prompt_tokens: 282,
        completion_tokens: 1,
      });
      const held = boundsOf(run.operation, run.input);
      if (held.kind !== "bounded") throw new Error("Not bounded");
      expect(held.meters.prompt_tokens).toBeGreaterThanOrEqual(282);
      expect(held.meters.completion_tokens).toBe(16);
      const structured = read("jina-reader/transcribe", {
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "page",
            schema: {
              type: "object",
              properties: { title: { type: "string" } },
            },
          },
        },
      });
      expect(
        undescribedParameters(structured.operation, structured.input),
      ).toEqual([]);
      expect(boundsOf(structured.operation, structured.input)).toMatchObject({
        kind: "bounded",
        meters: { prompt_tokens: 32768, completion_tokens: 16 },
      });
    });
  });

  // OpenAlex says what a call cost in `meta.cost_usd`, which is what a list, a search, a group and
  // the typeahead are charged. One entity by its id is free, an answer that is an error says
  // nothing and is charged nothing, and the most that a call may come to is $0.002.
  describe("what OpenAlex charged", () => {
    const CHARGED: Record<string, number> = {
      "openalex/search-works": 1_000,
      "openalex/search-authors": 1_000,
      "openalex/search-sources": 1_000,
      "openalex/search-topics": 1_000,
      "openalex/search-countries": 1_000,
      "openalex/search-institutions": 100,
      "openalex/search-works-no-result": 100,
      "openalex/group-by-type": 100,
      "openalex/autocomplete": 0,
      "openalex/autocomplete-no-result": 0,
      "openalex/work": 0,
      "openalex/author": 0,
      "openalex/entity-country": 0,
      "openalex/entity-institution": 0,
      "openalex/search-works-invalid-filter": 0,
      "openalex/search-works-invalid-key": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("openalex/"),
    )) {
      test(`${id}: what it charged`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: {},
          body: fixture.response.body,
        });
        if (CHARGED[id] === undefined) {
          // The tagging of a text says nothing of its cost and is not metered.
          expect(used.kind).toBe("unmetered");
          return;
        }
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.micro_usd ?? 0).toBe(CHARGED[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.micro_usd ?? 0).toBeGreaterThanOrEqual(CHARGED[id]);
      });
    }
  });

  // FRED charges nothing per call, so every recorded response is metered with no meters and holds
  // nothing.
  describe("what FRED charged", () => {
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("fred/"),
    )) {
      test(`${id}: metered with nothing`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        expect(used).toMatchObject({ kind: "metered", meters: {} });
        expect(boundsOf(operation, input)).toEqual({
          kind: "bounded",
          meters: {},
        });
      });
    }
  });

  // Keenable reports what each search or fetch took in `usage.credits`, and an error takes nothing.
  describe("what Keenable took", () => {
    const TOOK: Record<string, number> = {
      "keenable/search-invalid-key": 0,
      "keenable/search": 1,
      "keenable/search-realtime": 1,
      "keenable/fetch": 1,
      "keenable/fetch-live": 1,
      "keenable/fetch-prompt": 1,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("keenable/"),
    )) {
      test(`${id}: ${TOOK[id]} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }
  });

  // cloro reports what each sync monitor call charged in `x-credits-charged`, and metadata reads
  // (`get-countries`, `get-states`) are free.
  describe("what cloro charged", () => {
    const TOOK: Record<string, number> = {
      "cloro/monitor-google-invalid-key": 0,
      "cloro/get-countries": 0,
      "cloro/get-states": 0,
      "cloro/monitor-google": 5,
      "cloro/monitor-ai-mode": 6,
      "cloro/monitor-chatgpt": 7,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("cloro/"),
    )) {
      test(`${id}: ${TOOK[id]} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }
  });

  // Channel3 charges 1 credit per successful search/lookup call, and 0 for product details,
  // brands, categories, and websites (and 0 on errors).
  describe("what Channel3 charged", () => {
    const TOOK: Record<string, number> = {
      "channel3/search-invalid-key": 0,
      "channel3/search": 1,
      "channel3/lookup-product": 1,
      "channel3/get-product-detail": 0,
      "channel3/search-brands": 0,
      "channel3/search-categories": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("channel3/"),
    )) {
      test(`${id}: ${TOOK[id]} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }
  });

  // Octen reports search query counts, extra full-content results, and Pulse billing mode in
  // `meta.usage`, and errors take nothing.
  describe("what Octen used", () => {
    const EXPECTED_USAGE: Record<string, Record<string, number>> = {
      "octen/search-invalid-key": { queries: 0, full_content: 0 },
      "octen/search": { queries: 1, full_content: 0 },
      "octen/pulse-search-lite": { units: 1 },
      "octen/pulse-search-standard": { units: 2 },
      "octen/news-search": { queries: 1, full_content: 0 },
      "octen/broad-search": { queries: 2, full_content: 0 },
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("octen/"),
    )) {
      test(`${id}: metered within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        const want = EXPECTED_USAGE[id];
        if (want === undefined)
          throw new Error(`Missing expectation for ${id}`);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        for (const [meter, value] of Object.entries(want)) {
          expect(used.meters[meter] ?? 0, meter).toBe(value);
          expect(bound.meters[meter] ?? 0, meter).toBeGreaterThanOrEqual(value);
        }
      });
    }
  });

  // Strale reports exact euro cents charged in `result.price_cents`, strips `result.wallet_balance_cents`,
  // and keeps catalog/solution discovery reads free.
  describe("what Strale charged", () => {
    const TOOK: Record<string, number> = {
      "strale/execute-capability-invalid-key": 0,
      "strale/execute-capability-free": 0,
      "strale/execute-capability-paid": 3,
      "strale/list-capabilities": 0,
      "strale/search-capabilities": 0,
      "strale/list-solutions": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("strale/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} eur_cents, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.eur_cents ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.eur_cents ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // TheirStack reports exact credits consumed in the `x-credits-charged` header (1/job, 3/company,
  // 0 on empty matches, and 0 on free catalog reads).
  describe("what TheirStack charged", () => {
    const TOOK: Record<string, number> = {
      "theirstack/search-jobs-invalid-key": 0,
      "theirstack/search-jobs": 1,
      "theirstack/search-jobs-empty": 0,
      "theirstack/search-companies": 3,
      "theirstack/technographics": 3,
      "theirstack/buying-intents": 3,
      "theirstack/catalog-keywords": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("theirstack/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // IQAir counts 1 call per successful 2xx city/list response and 0 on errors.
  describe("what IQAir charged", () => {
    const TOOK: Record<string, number> = {
      "iqair/list-countries-invalid-key": 0,
      "iqair/get-city-invalid-key": 0,
      "iqair/list-countries": 1,
      "iqair/list-states": 1,
      "iqair/list-cities": 1,
      "iqair/get-city": 1,
      "iqair/get-nearest-city": 1,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("iqair/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} calls, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.calls ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.calls ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // Fundable reports credits used in `meta.credits_used` (including 0.1 on autocomplete search),
  // strips credit/balance fields from `meta`, and keeps industry/location taxonomy searches free.
  describe("what Fundable charged", () => {
    const TOOK: Record<string, number> = {
      "fundable/get-company-invalid-key": 0,
      "fundable/get-company": 1,
      "fundable/search-company": 0.1,
      "fundable/search-deals": 2,
      "fundable/list-investors": 2,
      "fundable/search-industries": 0,
      "fundable/search-locations": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("fundable/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // Vaquill reports exact credits billed in `creditsConsumed` (or `meta.creditsConsumed`),
  // auto-refunding empty filtered searches to 0, and keeps coverage/pricing/boards free.
  describe("what Vaquill charged", () => {
    const TOOK: Record<string, number> = {
      "vaquill/list-statutes-coverage-invalid-key": 0,
      "vaquill/list-statutes-coverage": 0,
      "vaquill/resolve-statute-citation": 2,
      "vaquill/search-statutes": 4,
      "vaquill/count-statute-sections": 1,
      "vaquill/list-rulemaking-dockets": 0,
      "vaquill/get-rulemaking-coverage": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("vaquill/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // Findymail charges 1 credit on a found email, 1 on any email verification, and 10 on a found phone;
  // misses on find-email / find-phone and all errors charge 0.
  describe("what Findymail charged", () => {
    const TOOK: Record<string, number> = {
      "findymail/find-email-invalid-key": 0,
      "findymail/find-email-no-result": 0,
      "findymail/find-email": 1,
      "findymail/verify-email-invalid-key": 0,
      "findymail/verify-email-no-such-mailbox": 1,
      "findymail/verify-email": 1,
      "findymail/find-phone-invalid-key": 0,
      "findymail/find-phone-no-result": 0,
      "findymail/find-phone-no-result-username": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("findymail/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // The Companies API reports credits charged in `meta.cost`, strips `meta.cost` & `meta.credits`,
  // and keeps reference taxonomy / count reads free.
  describe("what The Companies API charged", () => {
    const TOOK: Record<string, number> = {
      "the-companies-api/fetch-company-invalid-key": 0,
      "the-companies-api/fetch-company": 1,
      "the-companies-api/search-companies": 3,
      "the-companies-api/search-similar-companies": 3,
      "the-companies-api/fetch-company-by-email": 1,
      "the-companies-api/fetch-company-context": 5,
      "the-companies-api/count-companies": 0,
      "the-companies-api/search-industries": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("the-companies-api/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // Context.dev reports credits consumed in `key_metadata.credits_consumed` (and `x-credits-used`),
  // and `cost` strips `key_metadata` so `credits_remaining` is never exposed to callers.
  describe("what Context.dev charged", () => {
    const TOOK: Record<string, number> = {
      "context-dev/scrape-web-invalid-key": 0,
      "context-dev/scrape-web": 1,
      "context-dev/search-web": 1,
      "context-dev/map-urls": 1,
      "context-dev/search-brands": 1,
      "context-dev/retrieve-brand": 10,
      "context-dev/search-news": 1,
      "context-dev/search-companies": 2,
      "context-dev/search-people": 10,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("context-dev/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // TinyFish meters search-web per query and fetch-urls per extracted URL; 401 errors take nothing.
  describe("what TinyFish charged", () => {
    const TOOK: Record<string, { meter: string; amount: number }> = {
      "tinyfish/search-web-invalid-key": { meter: "queries", amount: 0 },
      "tinyfish/search-web": { meter: "queries", amount: 1 },
      "tinyfish/search-news": { meter: "queries", amount: 1 },
      "tinyfish/fetch-urls-invalid-key": { meter: "urls", amount: 0 },
      "tinyfish/fetch-urls": { meter: "urls", amount: 1 },
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("tinyfish/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected.amount} ${expected.meter}, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters[expected.meter] ?? 0).toBe(expected.amount);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters[expected.meter] ?? 0).toBeGreaterThanOrEqual(
          expected.amount,
        );
      });
    }
  });

  // Parallel meters its six synchronous Web Tools in fixed units/urls/requests; 401 errors take nothing.
  describe("what Parallel charged", () => {
    const TOOK: Record<string, { meter: string; amount: number }> = {
      "parallel/search-web-invalid-key": { meter: "units", amount: 0 },
      "parallel/search-web-fast": { meter: "units", amount: 1 },
      "parallel/search-web-advanced": { meter: "units", amount: 5 },
      "parallel/search-web-extra": { meter: "units", amount: 3 },
      "parallel/extract-pages": { meter: "urls", amount: 1 },
      "parallel/search-images": { meter: "units", amount: 1 },
      "parallel/search-places": { meter: "units", amount: 1 },
      "parallel/make-grounded-decision": { meter: "requests", amount: 1 },
      "parallel/search-entities": { meter: "units", amount: 100 },
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("parallel/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected.amount} ${expected.meter}, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters[expected.meter] ?? 0).toBe(expected.amount);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters[expected.meter] ?? 0).toBeGreaterThanOrEqual(
          expected.amount,
        );
      });
    }
  });

  // SerpApi counts every 2xx search (including empty result sets) as one search; errors count none.
  describe("what SerpApi charged", () => {
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("serpapi/"),
    )) {
      const expected = id === "serpapi/search-invalid-key" ? 0 : 1;
      test(`${id}: ${expected} searches, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.searches ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.searches ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }
  });

  // Search1API reports what each call charged in `x-search1api-credits`, and errors take nothing.
  describe("what Search1API charged", () => {
    const TOOK: Record<string, number> = {
      "search1api/search-invalid-key": 0,
      "search1api/search": 1,
      "search1api/news": 1,
      "search1api/crawl": 1,
      "search1api/maps": 3,
      "search1api/sitemap": 1,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("search1api/"),
    )) {
      test(`${id}: ${TOOK[id]} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(TOOK[id]);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(TOOK[id] ?? 0);
      });
    }
  });

  // Hunter says what it took in a header. It takes nothing for an address it does not find.
  describe("what Hunter took", () => {
    const TOOK: Record<string, number> = {
      "hunter/find-email": 1,
      "hunter/find-email-no-result": 0,
      "hunter/verify-email": 0.5,
    };
    for (const [id, took] of Object.entries(TOOK)) {
      test(`${id}: ${took} credits, within what was held`, () => {
        const found = fixtures.find((entry) => entry.id === id);
        if (found === undefined) throw new Error(`No fixture ${id}`);
        const { fixture } = found;
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        expect(used).toMatchObject({
          kind: "metered",
          meters: { credits: took },
        });
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits).toBeGreaterThanOrEqual(took);
      });
    }
  });

  // Canopy API charges 1 flat request per 2xx call and 0 on 401/404/transient partial errors.
  describe("what Canopy API charged", () => {
    const TOOK: Record<string, number> = {
      "canopyapi/product-invalid-key": 0,
      "canopyapi/product": 1,
      "canopyapi/product-not-found": 0,
      "canopyapi/search": 1,
      "canopyapi/deals": 1,
      "canopyapi/autocomplete": 1,
      "canopyapi/offers": 1,
      "canopyapi/seller": 1,
      "canopyapi/bestsellers": 1,
      "canopyapi/sales": 1,
      "canopyapi/stock": 1,
      "canopyapi/variants": 1,
      "canopyapi/gtin": 1,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("canopyapi/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} requests, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.requests ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.requests ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }

    test("marketplace routing and transient partial-error invariants hold", () => {
      const dfsAsin = namedOperation(
        "dataforseo/merchant-amazon-asin-live-advanced",
      );
      const canopyProduct = namedOperation("canopyapi/get-amazon-product");
      const canopySearch = namedOperation(
        "canopyapi/get-amazon-product-search-results",
      );
      if (
        dfsAsin === undefined ||
        canopyProduct === undefined ||
        canopySearch === undefined
      ) {
        throw new Error("Missing Amazon operations");
      }
      expect(
        operationInputOf(dfsAsin, { asin: "B073JYC4XM", country: "DE" }),
      ).toEqual({
        body: [
          { asin: "B073JYC4XM", location_code: 2276, language_code: "de_DE" },
        ],
      });
      expect(
        operationInputOf(dfsAsin, { asin: "B073JYC4XM", country: "CA" }),
      ).toEqual({
        body: [
          { asin: "B073JYC4XM", location_code: 2124, language_code: "en_US" },
        ],
      });
      expect(
        operationInputOf(dfsAsin, { asin: "B073JYC4XM", country: "SE" }),
      ).toBeInstanceOf(Declined);
      expect(
        operationInputOf(dfsAsin, { asin: "B073JYC4XM", country: "AQ" }),
      ).toBeInstanceOf(Declined);
      expect(
        operationInputOf(canopyProduct, { asin: "B073JYC4XM", country: "GB" }),
      ).toEqual({ query: { asin: "B073JYC4XM", domain: "UK" } });
      expect(
        operationInputOf(canopyProduct, { asin: "B073JYC4XM", country: "AQ" }),
      ).toBeInstanceOf(Declined);
      expect(canopyProduct.noResult?.billed).toBe(false);
      expect(canopySearch.noResult?.billed).toBe(true);
      const searchInput = inputOf(canopySearch, {
        query: { searchTerm: "earbuds", domain: "US" },
      });
      const transient = {
        status: 200,
        headers: { "content-type": "application/json" },
        body: {
          data: {
            amazonProductSearchResults: {
              productResults: {
                results: [],
                pageInfo: { currentPage: 1, totalPages: 0 },
              },
            },
          },
          errors: [
            {
              code: "SERVICE_UNAVAILABLE",
              path: ["amazonProductSearchResults", "productResults", "results"],
              message: "Temporary upstream failure",
            },
          ],
        },
      };
      expect(classify(canopySearch, searchInput, transient)).toEqual({
        kind: "failed",
        error: "provider_unavailable",
      });
      expect(usageOf(canopySearch, searchInput, transient)).toEqual({
        kind: "metered",
        called: true,
        meters: { requests: 0 },
      });

      // Canopy HTTP 200 empty offers is billed 1 request, while HTTP 404 remains unbilled (0).
      const canopyOffers = namedOperation(
        "canopyapi/get-amazon-product-offers",
      );
      const justoneSearch = namedOperation(
        "justoneapi/amazon-search-products-v1",
      );
      const serpAmzAuto = namedOperation("serpapi/amazon-autocomplete");
      if (
        canopyOffers === undefined ||
        justoneSearch === undefined ||
        serpAmzAuto === undefined
      ) {
        throw new Error("Missing Amazon operations");
      }
      const offersInput = inputOf(canopyOffers, {
        query: { asin: "B073JYC4XM", domain: "US" },
      });
      const emptyOffers200 = {
        status: 200,
        headers: { "content-type": "application/json" },
        body: {
          data: { amazonProduct: { offersPaginated: { offers: [] } } },
        },
      };
      expect(classify(canopyOffers, offersInput, emptyOffers200)).toEqual({
        kind: "no_result",
        billed: true,
      });
      expect(usageOf(canopyOffers, offersInput, emptyOffers200)).toEqual({
        kind: "metered",
        called: true,
        meters: { requests: 1 },
      });
      const notFound404 = {
        status: 404,
        headers: { "content-type": "application/json" },
        body: { errors: [{ code: 7002, message: "Product not found" }] },
      };
      expect(usageOf(canopyOffers, offersInput, notFound404)).toEqual({
        kind: "metered",
        called: false,
        meters: { requests: 0 },
      });

      // JustOneAPI normalizes UK -> GB and declines unsupported Amazon marketplaces.
      expect(
        operationInputOf(justoneSearch, { query: "earbuds", country: "UK" }),
      ).toEqual({ query: { keyword: "earbuds", country: "GB" } });
      expect(
        operationInputOf(justoneSearch, { query: "earbuds", country: "KR" }),
      ).toBeInstanceOf(Declined);

      // SerpApi amazon-autocomplete classifies widget-only responses as no_result (billed).
      const serpAutoInput = inputOf(serpAmzAuto, { query: { k: "zzzz" } });
      expect(
        classify(serpAmzAuto, serpAutoInput, {
          status: 200,
          headers: { "content-type": "application/json" },
          body: {
            suggestions: [{ value: "Filter by price", type: "WIDGET" }],
          },
        }),
      ).toEqual({ kind: "no_result", billed: true });
    });
  });

  // Rainforest API bills 1 credit per standard request (including 200 product-not-found misses),
  // 4 credits for stock-estimation, and 0 on 401/402/503 errors; `cost` strips account credit
  // balance fields from `request_info`, and `include_all_book_formats=true` is unbounded.
  describe("what Rainforest API charged", () => {
    const TOOK: Record<string, number> = {
      "rainforestapi/product-invalid-key": 0,
      "rainforestapi/product": 1,
      "rainforestapi/search": 1,
      "rainforestapi/search-sorted": 1,
      "rainforestapi/offers": 1,
      "rainforestapi/offers-not-found": 1,
      "rainforestapi/bestsellers": 1,
      "rainforestapi/bestsellers-url": 1,
      "rainforestapi/autocomplete": 1,
      "rainforestapi/stock-estimation": 4,
      "rainforestapi/asin-to-gtin": 1,
      "rainforestapi/also-bought": 1,
      "rainforestapi/reviews-unavailable": 0,
      "rainforestapi/categories-payment-required": 0,
    };
    for (const { id, fixture } of fixtures.filter((entry) =>
      entry.id.startsWith("rainforestapi/"),
    )) {
      const expected = TOOK[id];
      if (expected === undefined) throw new Error(`Missing expectation: ${id}`);
      test(`${id}: ${expected} credits, within what was held`, () => {
        const operation = catalog.operation(fixture.operation);
        if (operation === undefined) throw new Error("Unknown operation");
        const input = inputOf(operation, fixture.input);
        const used = usageOf(operation, input, {
          status: fixture.response.status,
          headers: fixture.response.headers,
          body: fixture.response.body,
        });
        if (used.kind !== "metered") throw new Error("Not metered");
        expect(used.meters.credits ?? 0).toBe(expected);
        const bound = boundsOf(operation, input);
        if (bound.kind !== "bounded") throw new Error("Not bounded");
        expect(bound.meters.credits ?? 0).toBeGreaterThanOrEqual(expected);
      });
    }

    test("product bounds enrichment credits, strips account credit balances, and search pages cleanly", () => {
      const operation = namedOperation("rainforestapi/product");
      if (operation === undefined) throw new Error("Unknown operation");
      expect(
        boundsOf(
          operation,
          inputOf(operation, {
            query: {
              amazon_domain: "amazon.com",
              asin: "B073JYC4XM",
              variant_prices: true,
              include_safety_product_resources: true,
            },
          }),
        ),
      ).toEqual({ kind: "bounded", meters: { credits: 4 } });
      expect(
        boundsOf(
          operation,
          inputOf(operation, {
            query: {
              amazon_domain: "amazon.com",
              asin: "B073JYC4XM",
              include_all_book_formats: true,
            },
          }),
        ).kind,
      ).toBe("unbounded");
      const stripped = withoutCost(operation, {
        request_info: {
          success: true,
          credits_used: 120,
          credits_used_this_request: 2,
          credits_remaining: 380,
          credits_reset_at: "2026-12-31T00:00:00.000Z",
        },
        product: { asin: "B073JYC4XM", title: "Card" },
      });
      expect(stripped).toEqual({
        request_info: { success: true },
        product: { asin: "B073JYC4XM", title: "Card" },
      });
      const searchOp = namedOperation("rainforestapi/search");
      const searchFixture = fixtures.find(
        (entry) => entry.id === "rainforestapi/search",
      );
      if (searchOp === undefined || searchFixture === undefined)
        throw new Error("Missing rainforestapi/search");
      const searchInput = inputOf(searchOp, searchFixture.fixture.input);
      const searchAnswer = {
        status: searchFixture.fixture.response.status,
        headers: searchFixture.fixture.response.headers,
        body: searchFixture.fixture.response.body,
      };
      expect(nextPage(searchOp, searchInput, searchAnswer)).toEqual({
        kind: "more",
        set: {
          query: {
            amazon_domain: "amazon.com",
            search_term: "memory cards",
            page: 2,
          },
        },
      });
      expect(
        nextPage(searchOp, searchInput, {
          ...searchAnswer,
          body: {
            ...(searchAnswer.body as Record<string, Json>),
            pagination: {
              current_page: 20,
              total_pages: 20,
              next_page_link: "https://www.amazon.com/stale",
            },
          },
        }),
      ).toEqual({ kind: "last" });
      const page2 = nextRequest(catalog, searchOp, searchInput, searchAnswer);
      expect(page2?.url).toBe(
        "https://api.rainforestapi.com/request?type=search&amazon_domain=amazon.com&search_term=memory%20cards&page=2",
      );
    });
  });

  test("a response that is missing what the definition promises is refused", () => {
    const operation = namedOperation("serper/search");
    if (operation === undefined) throw new Error("Unknown operation");
    for (const body of [
      {},
      { organic: "none" },
      { organic: [{ title: "x" }] },
      { organic: [{ title: 1, link: "https://a.example" }] },
    ])
      expect(
        outputProblems(operation, body).length,
        JSON.stringify(body),
      ).toBeGreaterThan(0);
  });
});
