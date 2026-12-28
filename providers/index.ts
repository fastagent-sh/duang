import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { ahrefs } from "./ahrefs/provider";
import { airtable } from "./airtable/provider";
import { alchemy } from "./alchemy/provider";
import { apify } from "./apify/provider";
import { apollo } from "./apollo/provider";
import { applePodcasts } from "./apple-podcasts/provider";
import { artificialAnalysis } from "./artificial-analysis/provider";
import { asana } from "./asana/provider";
import { ashby } from "./ashby/provider";
import { atlassian } from "./atlassian/provider";
import { attio } from "./attio/provider";
import { axiom } from "./axiom/provider";
import { beehiiv } from "./beehiiv/provider";
import { binance } from "./binance/provider";
import { birdeye } from "./birdeye/provider";
import { bounceban } from "./bounceban/provider";
import { braze } from "./braze/provider";
import { brightData } from "./bright-data/provider";
import { browserbase } from "./browserbase/provider";
import { calcom } from "./calcom/provider";
import { calendly } from "./calendly/provider";
import { canopyapi } from "./canopyapi/provider";
import { channel3 } from "./channel3/provider";
import { circleci } from "./circleci/provider";
import { clickup } from "./clickup/provider";
import { clinicaltrials } from "./clinicaltrials/provider";
import { cloro } from "./cloro/provider";
import { cloudflare } from "./cloudflare/provider";
import { cloudflareDns } from "./cloudflare-dns/provider";
import { coingecko } from "./coingecko/provider";
import { contactout } from "./contactout/provider";
import { contextDev } from "./context-dev/provider";
import { context7 } from "./context7/provider";
import { courtlistener } from "./courtlistener/provider";
import { cratesIo } from "./crates-io/provider";
import { crossref } from "./crossref/provider";
import { crunchbase } from "./crunchbase/provider";
import { customerio } from "./customerio/provider";
import { cveOrg } from "./cve-org/provider";
import { datadog } from "./datadog/provider";
import { dataforseo } from "./dataforseo/provider";
import { defillama } from "./defillama/provider";
import { devto } from "./devto/provider";
import { digitalocean } from "./digitalocean/provider";
import { dingtalk } from "./dingtalk/provider";
import { discord } from "./discord/provider";
import { docusign } from "./docusign/provider";
import { doppler } from "./doppler/provider";
import { dune } from "./dune/provider";
import { ecfr } from "./ecfr/provider";
import { europepmc } from "./europepmc/provider";
import { exa } from "./exa/provider";
import { federalRegister } from "./federal-register/provider";
import { feishu } from "./feishu/provider";
import { figma } from "./figma/provider";
import { findymail } from "./findymail/provider";
import { firecrawl } from "./firecrawl/provider";
import { fly } from "./fly/provider";
import { frankfurter } from "./frankfurter/provider";
import { fred } from "./fred/provider";
import { front } from "./front/provider";
import { fullenrich } from "./fullenrich/provider";
import { fundable } from "./fundable/provider";
import { github } from "./github/provider";
import { gitlab } from "./gitlab/provider";
import { gleif } from "./gleif/provider";
import { gmail } from "./gmail/provider";
import { googleAds } from "./google-ads/provider";
import { googleAnalytics } from "./google-analytics/provider";
import { googleBigquery } from "./google-bigquery/provider";
import { googleCalendar } from "./google-calendar/provider";
import { googleDocs } from "./google-docs/provider";
import { googleDrive } from "./google-drive/provider";
import { googleSearchConsole } from "./google-search-console/provider";
import { googleSheets } from "./google-sheets/provider";
import { googleTagManager } from "./google-tag-manager/provider";
import { greenhouse } from "./greenhouse/provider";
import { growthbook } from "./growthbook/provider";
import { hackerNews } from "./hacker-news/provider";
import { helius } from "./helius/provider";
import { hetzner } from "./hetzner/provider";
import { honeycomb } from "./honeycomb/provider";
import { hubspot } from "./hubspot/provider";
import { huggingface } from "./huggingface/provider";
import { hunter } from "./hunter/provider";
import { incidentio } from "./incidentio/provider";
import { infisical } from "./infisical/provider";
import { instantly } from "./instantly/provider";
import { intercom } from "./intercom/provider";
import { iqair } from "./iqair/provider";
import { jinaReader } from "./jina-reader/provider";
import { justoneapi } from "./justoneapi/provider";
import { kalshi } from "./kalshi/provider";
import { keenable } from "./keenable/provider";
import { kit } from "./kit/provider";
import { klaviyo } from "./klaviyo/provider";
import { langfuse } from "./langfuse/provider";
import { lark } from "./lark/provider";
import { launchdarkly } from "./launchdarkly/provider";
import { lemlist } from "./lemlist/provider";
import { lever } from "./lever/provider";
import { linear } from "./linear/provider";
import { linode } from "./linode/provider";
import { loops } from "./loops/provider";
import { mailchimp } from "./mailchimp/provider";
import { mercury } from "./mercury/provider";
import { metaAds } from "./meta-ads/provider";
import { microsoft365 } from "./microsoft365/provider";
import { mixpanel } from "./mixpanel/provider";
import { neon } from "./neon/provider";
import { netlify } from "./netlify/provider";
import { notion } from "./notion/provider";
import { npmRegistry } from "./npm-registry/provider";
import { octen } from "./octen/provider";
import { okx } from "./okx/provider";
import { openMeteo } from "./open-meteo/provider";
import { openaiAdmin } from "./openai-admin/provider";
import { openalex } from "./openalex/provider";
import { openfda } from "./openfda/provider";
import { openrouter } from "./openrouter/provider";
import { opensanctions } from "./opensanctions/provider";
import { osv } from "./osv/provider";
import { paddle } from "./paddle/provider";
import { pagerduty } from "./pagerduty/provider";
import { pandadoc } from "./pandadoc/provider";
import { parallel } from "./parallel/provider";
import { partnerstack } from "./partnerstack/provider";
import { paypal } from "./paypal/provider";
import { peopleDataLabs } from "./people-data-labs/provider";
import { pinterest } from "./pinterest/provider";
import { pipedrive } from "./pipedrive/provider";
import { planetscale } from "./planetscale/provider";
import { polar } from "./polar/provider";
import { polymarket } from "./polymarket/provider";
import { polymarketPerps } from "./polymarket-perps/provider";
import { posthog } from "./posthog/provider";
import { postiz } from "./postiz/provider";
import { postmark } from "./postmark/provider";
import { prospeo } from "./prospeo/provider";
import { pulumi } from "./pulumi/provider";
import { pypi } from "./pypi/provider";
import { quickbooks } from "./quickbooks/provider";
import { railway } from "./railway/provider";
import { rainforestapi } from "./rainforestapi/provider";
import { ramp } from "./ramp/provider";
import { rdap } from "./rdap/provider";
import { redditads } from "./redditads/provider";
import { render } from "./render/provider";
import { resend } from "./resend/provider";
import { reverseContact } from "./reverse-contact/provider";
import { salesforce } from "./salesforce/provider";
import { scrapecreators } from "./scrapecreators/provider";
import { search1api } from "./search1api/provider";
import { secEdgar } from "./sec-edgar/provider";
import { sendgrid } from "./sendgrid/provider";
import { sentry } from "./sentry/provider";
import { serpapi } from "./serpapi/provider";
import { serper } from "./serper/provider";
import { shopify } from "./shopify/provider";
import { slack } from "./slack/provider";
import { snowflake } from "./snowflake/provider";
import { statsig } from "./statsig/provider";
import { statuspage } from "./statuspage/provider";
import { steel } from "./steel/provider";
import { strale } from "./strale/provider";
import { stripe } from "./stripe/provider";
import { supabase } from "./supabase/provider";
import { surf } from "./surf/provider";
import { tavily } from "./tavily/provider";
import { telegram } from "./telegram/provider";
import { theCompaniesApi } from "./the-companies-api/provider";
import { theirstack } from "./theirstack/provider";
import { tikhub } from "./tikhub/provider";
import { tiktokAds } from "./tiktok-ads/provider";
import { tinyfish } from "./tinyfish/provider";
import { tranco } from "./tranco/provider";
import { trello } from "./trello/provider";
import { turso } from "./turso/provider";
import { twitterapiIo } from "./twitterapi-io/provider";
import { upstash } from "./upstash/provider";
import { usaspending } from "./usaspending/provider";
import { vaquill } from "./vaquill/provider";
import { vercel } from "./vercel/provider";
import { webflow } from "./webflow/provider";
import { wecom } from "./wecom/provider";
import { whatsappBusiness } from "./whatsapp-business/provider";
import { wikipedia } from "./wikipedia/provider";
import { wordpress } from "./wordpress/provider";
import { workable } from "./workable/provider";
import { worldBank } from "./world-bank/provider";
import { x } from "./x/provider";
import { xero } from "./xero/provider";
import { yahooFinance } from "./yahoo-finance/provider";
import { youtube } from "./youtube/provider";
import { zendesk } from "./zendesk/provider";
import { zohoMail } from "./zoho-mail/provider";

/** Every definition in the catalog. Each is compiled and checked where the catalog is loaded. */
export const definitions: readonly ProviderDefinition[] = [
  ahrefs,
  airtable,
  alchemy,
  apify,
  apollo,
  applePodcasts,
  artificialAnalysis,
  asana,
  ashby,
  atlassian,
  attio,
  axiom,
  beehiiv,
  binance,
  birdeye,
  bounceban,
  braze,
  brightData,
  browserbase,
  calcom,
  calendly,
  canopyapi,
  channel3,
  circleci,
  clickup,
  clinicaltrials,
  cloro,
  cloudflare,
  cloudflareDns,
  coingecko,
  crossref,
  contactout,
  courtlistener,
  contextDev,
  context7,
  cratesIo,
  crunchbase,
  cveOrg,
  customerio,
  datadog,
  dataforseo,
  defillama,
  devto,
  digitalocean,
  dingtalk,
  discord,
  docusign,
  doppler,
  dune,
  ecfr,
  europepmc,
  exa,
  federalRegister,
  feishu,
  figma,
  findymail,
  firecrawl,
  fly,
  fred,
  front,
  fullenrich,
  fundable,
  github,
  gitlab,
  gleif,
  gmail,
  googleAds,
  googleAnalytics,
  googleBigquery,
  googleCalendar,
  googleDocs,
  googleDrive,
  googleSearchConsole,
  googleSheets,
  googleTagManager,
  greenhouse,
  growthbook,
  hackerNews,
  helius,
  hetzner,
  honeycomb,
  hubspot,
  huggingface,
  hunter,
  incidentio,
  infisical,
  instantly,
  intercom,
  jinaReader,
  iqair,
  justoneapi,
  kalshi,
  keenable,
  kit,
  klaviyo,
  langfuse,
  lark,
  launchdarkly,
  lemlist,
  lever,
  linear,
  linode,
  loops,
  mailchimp,
  mercury,
  metaAds,
  microsoft365,
  mixpanel,
  neon,
  netlify,
  notion,
  octen,
  okx,
  openaiAdmin,
  openalex,
  openfda,
  opensanctions,
  openrouter,
  npmRegistry,
  openMeteo,
  osv,
  paddle,
  pagerduty,
  pandadoc,
  parallel,
  partnerstack,
  paypal,
  peopleDataLabs,
  pinterest,
  pipedrive,
  planetscale,
  polar,
  polymarket,
  polymarketPerps,
  posthog,
  pypi,
  postiz,
  postmark,
  prospeo,
  pulumi,
  quickbooks,
  railway,
  rainforestapi,
  ramp,
  rdap,
  redditads,
  render,
  resend,
  salesforce,
  scrapecreators,
  reverseContact,
  search1api,
  secEdgar,
  sendgrid,
  sentry,
  serpapi,
  serper,
  shopify,
  slack,
  snowflake,
  statsig,
  statuspage,
  steel,
  strale,
  stripe,
  supabase,
  tavily,
  theCompaniesApi,
  theirstack,
  surf,
  telegram,
  tikhub,
  tiktokAds,
  tinyfish,
  tranco,
  trello,
  turso,
  twitterapiIo,
  upstash,
  usaspending,
  vaquill,
  vercel,
  webflow,
  wecom,
  whatsappBusiness,
  wikipedia,
  wordpress,
  workable,
  worldBank,
  frankfurter,
  x,
  xero,
  youtube,
  yahooFinance,
  zendesk,
  zohoMail,
];
