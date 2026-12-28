// What a recording is put through before it is written, so that a fixture holds nothing of a real
// person. It keeps the shape of the answer and replaces everything in it, but for what cannot say
// who anyone is: numbers that count, dates, a few fields of fixed values, and the names of
// companies and products. What it does not recognize is replaced, not kept.

/** Providers whose answers are of markets and infrastructure: they name nobody. */
const NOBODY = new Set([
  "alchemy",
  "binance",
  "birdeye",
  "cloudflare-dns",
  "coingecko",
  "defillama",
  "dune",
  "frankfurter",
  "fred",
  "helius",
  "iqair",
  "okx",
  "open-meteo",
  "tranco",
  "world-bank",
]);

export const namesPeople = (provider: string): boolean => !NOBODY.has(provider);

/** Providers of what people post and who they are, where every id leads to somebody. */
const OF_PEOPLE = new Set([
  "apify",
  "apollo",
  "bounceban",
  "bright-data",
  "context-dev",
  "contactout",
  "findymail",
  "fullenrich",
  "fundable",
  "hacker-news",
  "hunter",
  "justoneapi",
  "people-data-labs",
  "prospeo",
  "scrapecreators",
  "tikhub",
  "twitterapi-io",
]);

/** A key that says which account, whoever the provider is. */
const ACCOUNT =
  /(user|author|owner|account|creator|member|channel)_?(id|ids|Id|ID|name|Name|urn)$|^(uid|mid|sec_uid|secUid|unique_id|uniqueId|username|userName|user_name|screen_name|screenName|handle|login|open_id|shortcode)$/;
/** A request's field that names a person. */
const NAMED =
  /^(handle|username|userName|user_name|screen_name|uniqueId|unique_id|login|sec_uid|secUid|user_id|userId|uid|authorId|author_id|channelId|channel_id|profile|profile_url|linkedin_url|linkedin_handle)$/i;

/** A key whose value says which one of many: an account, a post, a record. */
const IDENTIFIER =
  /(^|_)(id|ids|uid|uids|pk|mid|aid|cid|bvid|vid|urn|guid|uuid|uri|hash|uin|login|slug|shortcode|handle|username|user_name|screen_name|unique_id|sec_uid)$|[a-z](Id|ID|Ids|Urn|Handle|Username)$|^(id|userName|uniqueId|screenName|secUid)$/;
/** A key whose value is one of a fixed set, or a unit of measure. */
const FIXED =
  /(^|_)(type|types|status|state|kind|code|unit|currency|lang|language|locale|country|country_code|format|mime|mime_type|sort|mode|level|method|platform|object|category|codec|resolution|definition|quality|ratio|gender|__typename|operation|billing|tier|plan|role|severity|exchange|symbol|ticker|interval|period|timezone|currency_code|success|ok|corpus|corpusType)$|[a-z](Type|Status|Code|Kind|Format|Level|Mode|Unit)$/i;
/** What a company, a product or an industry is called, which names no person. */
const ORGANIZATION =
  /^(company|company_name|companyName|organization|organisation|organization_name|employer|brand|brand_name|industry|industries|domain|domains|registrar|asin|data_asin|parent_asin|sku|seller_id|subreddit|subreddit_name|subreddit_name_prefixed)$/;
const OF_ORGANIZATION =
  /^(company|companies|organization|organisation|organizations|employer|brand|brands|current_company|subreddit)$/;
/** What an object holds beside its `name` when it is a company's and not a person's. */
const OF_COMPANY =
  /^(industry|industries|employee_count|employeeCount|staff_count|staffCount|company_size|universal_?name|universalName|specialities|specialties|headquarters?)$/;

/** Path and query words of an address that say what it is of, and not whose it is. */
const WORDS = new Set(
  "api sp v1 v2 v3 v4 v5 in company companies school p reel reels video videos watch status user users channel channels posts post comments comment r u s t search hashtag tag tags explore dp product products item items gp pin profile people place maps web www com html json en us zh cn pages groups events jobs view title name article articles questions question answer wiki docs document documents".split(
    " ",
  ),
);
/** Sites whose addresses a definition reads an id out of, which stay on their own host. */
const SITES =
  /(^|\.)(linkedin|youtube|youtu|tiktok|douyin|instagram|facebook|threads|twitter|x|reddit|bilibili|weibo|xiaohongshu|zhihu|kuaishou|weixin|qq|telegram|t|bsky|pinterest|github|amazon|walmart|ebay|yelp|tripadvisor|trustpilot|google|apple|wikipedia|arxiv|doi|sec|europa|pubmed|ncbi|spotify|taobao|tmall|jd|1688|imdb)\.(com|org|gov|be|me|app|net|co|cn)$/;
const MEDIA_HOST =
  /(tiktokcdn|tiktokv|douyinpic|douyinvod|byteimg|ibytedtos|cdninstagram|fbcdn|twimg|ytimg|googlevideo|ggpht|googleusercontent|githubusercontent|redd\.it|redditmedia|sinaimg|xhscdn|hdslb|bilivideo|biliimg|yximgs|kwaicdn|kwimgs|zhimg|licdn|telesco\.pe|telegram-cdn|pinimg|scdn\.co|cdn\.bsky|muscdn|cache\.tikhub|mzstatic|ssl-images-amazon|media-amazon|gstatic)/i;
const FILE = /\.(jpe?g|png|webp|gif|heic|mp4|m3u8|mp3|m4a|pdf|svg|vtt|srt)$/i;

const PLAIN = [
  /^$/,
  /^(true|false|yes|no|null|none|ok|success|succeeded|failed|error)$/i,
  // Dates and times, as the answers write them.
  /^\d{4}(-\d\d){0,2}([T ][\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/,
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? (\w{3} \d\d|\d\d? \w{3} \d{4}) [\d:]+( [+-]\d{4}| GMT)?( \d{4})?$/,
  // Counts, amounts, lengths of time and how long ago.
  /^[-+]?[$€£¥]?\d{1,3}(,\d{3})*(\.\d+)?\s*[KMBkmb%万亿]?\+?( (views?|followers|subscribers|likes|ratings?|reviews?|videos|comments|results|employees))?$/,
  /^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/,
  /^[A-Z]{2,5}$/,
  /^\d+(:\d\d)+$/,
  /^P?T?(\d+[HMS])+$/,
  /^\d+\+? (second|minute|hour|day|week|month|year)s? ago$/,
  /^(application|image|video|audio|text)\/[\w.+-]+(; ?[\w="-]+)*$/,
  /^#[0-9a-fA-F]{6}$/,
  // The shop itself and the condition of what it sells, which a definition reads.
  /^(Amazon(\.com)?|New|Used)$/,
];
/** What this module makes, which it leaves as it is. */
const MADE =
  /^(Sample (text|line of speech)( \d+)?|[a-z0-9]{0,4}sample\d*|9000\d+|jane\.doe@example\.com|jane-doe-example|janedoe|Jane( Doe)?|Doe|\+15550100000)$|^(t[1-6]_|urn:li:\w+:|did:plc:)[a-z0-9]{0,4}sample\d*$|^https:\/\/(media\.)?example\.com\/[\w-]*\d[\w.]*$/i;
/** A researcher's own identifier. */
const ORCID = /\d{4}-\d{4}-\d{4}-\d{3}[\dX]/g;
const NO_ORCID = "0000-0000-0000-0001";
const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
const EMAILS = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const ADDRESS_OF_JANE = "jane.doe@example.com";

const isNode = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What a string holds as JSON, or undefined for text that only looks like it. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Subtitles with their cue numbers and times kept, and each line of speech replaced. */
function captions(text: string): string {
  return text.replace(
    /^(?!WEBVTT|\d+\s*$|.*-->|\s*$).+$/gm,
    "Sample line of speech",
  );
}

/**
 * One anonymization: a value that is the same in two places, or in two recordings, is replaced by
 * the same one.
 */
export class Anonymizer {
  /** What was replaced, and what by. */
  readonly made = new Map<string, string>();
  /** The replaced values that say which one of many, and what by. */
  readonly identities = new Map<string, string>();
  /** Whether the recording is of a provider where every id leads to somebody. */
  people = false;
  /** What the request of the recording at hand was made with, and what is written for it. */
  #request = new Map<string, { made: string; inPath: boolean }>();
  #count = 0;

  /** Whether what stands under `key` says which one of many, so that it names somebody. */
  #identifies(key: string): boolean {
    return ACCOUNT.test(key) || (this.people && IDENTIFIER.test(key));
  }

  #once(value: string, make: (count: number) => string): string {
    let made = this.made.get(value);
    if (made === undefined) {
      made = make(++this.#count);
      this.made.set(value, made);
    }
    return made;
  }

  /** An identifier of the same kind: digits for digits, and the prefix that says what it is. */
  identifier(value: string): string {
    if (MADE.test(value) || value === "") return value;
    const prefixed = /^(t[1-6]_|urn:li:\w+:|did:plc:)(.+)$/.exec(value);
    if (prefixed !== null)
      return `${prefixed[1]}${this.identifier(prefixed[2] as string)}`;
    let made = this.identities.get(value);
    if (made !== undefined) return made;
    const n = ++this.#count;
    if (/^\d+$/.test(value)) {
      // Short enough to be read as a number without losing digits.
      const length = Math.min(value.length, 15);
      made = `9000${String(n).padStart(Math.max(0, length - 4), "0")}`;
    } else {
      const prefix = /^(UC|UU|BV|MS4w|PL|av)/.exec(value)?.[0] ?? "";
      // The same length where it has room, so that what checks an id's form still takes it.
      const room = value.length - prefix.length - "sample".length;
      made = `${prefix}sample${String(n).padStart(Math.max(0, room), "0")}`;
    }
    this.identities.set(value, made);
    return made;
  }

  text(value: string): string {
    if (MADE.test(value)) return value;
    if (value.includes("-->")) return this.#once(value, () => captions(value));
    return this.#once(value, (n) => `Sample text ${n}`);
  }

  address(value: string): string {
    if (MADE.test(value)) return value;
    let url: URL;
    try {
      url = new URL(value.startsWith("//") ? `https:${value}` : value);
    } catch {
      return this.text(value);
    }
    const file = FILE.exec(url.pathname)?.[0] ?? "";
    if (file !== "" || MEDIA_HOST.test(url.hostname))
      return this.#once(
        value,
        (n) => `https://media.example.com/${n}${file.toLowerCase()}`,
      );
    if (!SITES.test(url.hostname))
      return this.#once(value, (n) => `https://example.com/${n}`);
    const word = (part: string) =>
      WORDS.has(part.toLowerCase())
        ? part
        : part.startsWith("@")
          ? `@${this.identifier(part.slice(1))}`
          : this.identifier(part);
    const path = url.pathname
      .split("/")
      .map((part) => (part === "" ? part : word(decodeURIComponent(part))))
      .join("/");
    const query = [...url.searchParams]
      .filter(([name]) =>
        /^(v|id|list|k|q|item_id|itemId|vid|seller|smid)$/.test(name),
      )
      // A shop's id stays: it is a company's.
      .map(
        ([name, part]) =>
          `${name}=${name === "seller" || name === "smid" ? part : word(part)}`,
      )
      .join("&");
    const made = `${url.protocol}//${url.hostname}${path}${query === "" ? "" : `?${query}`}`;
    this.identities.set(value, made);
    return made;
  }

  /** An answer's body, with everything that could say who someone is replaced. */
  body(body: unknown): unknown {
    const walk = (
      value: unknown,
      key: string,
      parent: string,
      answered: boolean,
      depth: number,
      company = false,
    ): unknown => {
      if (Array.isArray(value))
        return value.map((one) => walk(one, key, parent, answered, depth));
      if (isNode(value)) {
        const status = Object.keys(value).some((name) =>
          /^(code|status|status_code|statusCode|success|request_id|router|error)$/.test(
            name,
          ),
        );
        return Object.fromEntries(
          Object.entries(value).map(([name, one]) => [
            // A key that is itself an id, or a word someone wrote.
            /^\d{6,}$/.test(name)
              ? this.identifier(name)
              : /[^\x20-\x7e]/.test(name) || (this.people && /\s/.test(name))
                ? this.text(name)
                : name,
            walk(
              one,
              name,
              key,
              status,
              depth + 1,
              Object.keys(value).some((other) => OF_COMPANY.test(other)),
            ),
          ]),
        );
      }
      if (typeof value === "number")
        return this.#identifies(key) && value >= 1000
          ? Number(this.identifier(String(value)))
          : value;
      if (typeof value !== "string") return value;
      // A review's id leads to who wrote it.
      if (key === "review_id") return "sample-review";
      // Products, shops and communities.
      if (ORGANIZATION.test(key) && !EMAIL.test(value)) return value;
      if (EMAIL.test(value)) return ADDRESS_OF_JANE;
      // A post's short code, and a telephone number, whatever they look like.
      if (this.people && key === "code" && /^[\w-]{10,12}$/.test(value))
        return this.identifier(value);
      if (/phone|mobile|whatsapp/i.test(key) && /\d{7}/.test(value))
        return "+15550100000";
      if (this.#identifies(key) && !/^(https?:)?\/\//.test(value))
        return value.length < 2 ? value : this.identifier(value);
      const document = /^[{[]["[{]/.test(value) ? parsed(value) : undefined;
      if (document !== undefined)
        return JSON.stringify(walk(document, key, parent, false, depth));
      if (PLAIN.some((one) => one.test(value))) return value;
      // An id of a document, a company or a dataset.
      if (IDENTIFIER.test(key) && /^[\w.:/-]{1,80}$/.test(value)) return value;
      if (/^next/.test(key) && /^https:\/\/api\./.test(value)) return value;
      if (/^(https?:)?\/\/\S+$/.test(value)) return this.address(value);
      if (FIXED.test(key) && /^[\w .:/+-]{1,40}$/.test(value)) return value;
      // What happened, in a word.
      if (
        /^(result|state|action|eventAction)$/.test(key) &&
        /^[a-z_ ]+$/i.test(value)
      )
        return value;
      if (
        ORGANIZATION.test(key) ||
        (key === "name" && (company || OF_ORGANIZATION.test(parent)))
      )
        return value;
      // The provider's own words about the request: an error, or what it charges.
      if (
        answered &&
        depth <= 2 &&
        /^(message|readableMessage|message_zh|cache_message|cache_message_zh|detail|error)$/.test(
          key,
        )
      )
        return value.replace(EMAILS, ADDRESS_OF_JANE);
      // The names of errors and of what is charged for, and the API's address of the next page.
      if (key === "name" && /(Error|Exception)$|^sku_/.test(value))
        return value;
      return this.text(value);
    };
    return walk(body, "", "", false, 0);
  }

  /** What a request was made with: only what names a person or what a person posted. */
  asked(value: unknown, key = "", inPath = false): unknown {
    if (Array.isArray(value))
      return value.map((one) => this.asked(one, key, inPath));
    if (isNode(value))
      return Object.fromEntries(
        Object.entries(value).map(([name, one]) => [
          name,
          this.asked(one, name, inPath || name === "path"),
        ]),
      );
    const given = typeof value === "number" ? String(value) : value;
    if (typeof given !== "string" || given === "" || MADE.test(given))
      return value;
    const unnamed = given.replace(ORCID, NO_ORCID);
    if (unnamed !== given) {
      this.#request.set(given, { made: unnamed, inPath });
      this.#request.set(given.replace(/^orcid:/, ""), {
        made: unnamed.replace(/^orcid:/, ""),
        inPath,
      });
      return unnamed;
    }
    let made: string | undefined;
    if (/(^|_)email$/i.test(key) || EMAIL.test(given)) made = ADDRESS_OF_JANE;
    else if (/^(full_?name|first_?name|last_?name)$/i.test(key))
      made = /^first/i.test(key)
        ? "Jane"
        : /^last/i.test(key)
          ? "Doe"
          : "Jane Doe";
    else if (/^(https?:)?\/\//.test(given)) {
      if (this.people) made = this.address(given);
    } else if (NAMED.test(key)) made = this.identifier(given);
    else if (this.people && given.length >= 6)
      made = this.identities.get(given);
    if (made === undefined || made === given) return value;
    this.#request.set(given, { made, inPath });
    return typeof value === "number" ? Number(made) : made;
  }

  /** The address a request was sent to, with what `asked` replaced replaced there too. */
  sent(address: string): string {
    const [before = "", query] = address.split("?");
    let path = before;
    for (const [given, { made, inPath }] of this.#request)
      if (inPath)
        for (const from of [given, encodeURIComponent(given)])
          path = path
            .split("/")
            .map((part) => (part === from ? encodeURIComponent(made) : part))
            .join("/");
    if (query === undefined) return path;
    const parts = query.split("&").map((part) => {
      const at = part.indexOf("=");
      if (at < 0) return part;
      const given = decodeURIComponent(part.slice(at + 1).replaceAll("+", " "));
      const found = this.#request.get(given);
      return found === undefined
        ? part
        : `${part.slice(0, at)}=${new URLSearchParams({ v: found.made }).toString().slice(2)}`;
    });
    return `${path}?${parts.join("&")}`;
  }

  /** A whole recording of a provider. */
  fixture(
    provider: string,
    recorded: Record<string, unknown>,
  ): Record<string, unknown> {
    this.people = OF_PEOPLE.has(provider);
    this.#request = new Map();
    const out: Record<string, unknown> = { ...recorded };
    const response = recorded.response as Record<string, unknown> | undefined;
    if (response?.body !== undefined)
      out.response = { ...response, body: this.body(response.body) };
    if (recorded.input !== undefined) out.input = this.asked(recorded.input);
    const request = recorded.request as Record<string, unknown> | undefined;
    if (request !== undefined) {
      const body =
        request.body === undefined ? {} : { body: this.asked(request.body) };
      out.request = {
        ...request,
        ...(typeof request.url === "string"
          ? { url: this.sent(request.url) }
          : {}),
        ...body,
      };
    }
    return out;
  }
}

// Vendors' documents show their operations with real accounts, posts and share links. What follows
// takes those out of source text; the generators write through it, and the catalog test refuses a
// file that it would still change.

/** Sources about what people post and who they are, where an id in an example leads to somebody. */
const OF_POSTS =
  /^(packages\/server\/test\/capabilities-(social-cn|social-core|tikhub-routes)\.|capabilities\/(bilibili|bluesky|douyin|facebook|instagram|kuaishou|linkedin|reddit|threads|tiktok|weibo|x|xiaohongshu|youtube|zhihu)\.|providers\/(apify|bright-data|cloro|context-dev|justoneapi|scrapecreators|serpapi|tikhub|twitterapi-io)\/(?!fixtures\/))/;

const DIGITS = (length: number) =>
  `9000${"1".padStart(Math.max(1, Math.min(length, 15) - 4), "0")}`;
/** A short code of the same length, with the prefix that says what it is. */
const CODE = (length: number, value = "") => {
  const prefix = /^(UC|UU|PL)/.exec(value)?.[0] ?? "";
  return `${prefix}sample${"1".padStart(Math.max(1, length - 6 - prefix.length), "0")}`;
};
/** A value that is made up already, or says that it stands for one. */
const PLACEHOLDER = /sample|example|query|^(9000|0+1$|123456|tt\d)|_ID$/i;

/** Accounts of organizations, which may be named. */
const ORGANIZATIONS =
  /^(nasa|instagram|tiktok|bsky\.app|cloudflaredevelopers|telegram|botfather|discussbot|imagebot|openai|meta|google|cocacola|pepsico|spurs|zoobarcelona|australiazoo)$/i;
/** Posts that an organization made, which examples may point at: TikTok's own video. */
const ORGANIZATIONS_POSTS = new Set(["7106594312292453675"]);
/** What stands where an account's name would, in an address. */
const PAGES =
  /^(\.?janedoe|p|reels?|explore|events|groups|marketplace|watch|channel|posts?|video|music|shop|view|aweme|passport|api|search|i|r|home|share|embed|docs|documentation|developers|about|business|legal|terms|privacy|help|login|oauth2|intent|hashtag|tv|stories|accounts|direct|v2|comments|profile|user|ideas|pin|clips|spotlight|oauth|_|sample\d*|abc|xxx)$/i;

/** Short links, each of which leads to one post. */
const SHORT =
  /((?:v\.douyin\.com|vt\.tiktok\.com|www\.tiktok\.com\/t|v\.kuaishou\.com|www\.kuaishou\.com\/f|b23\.tv|youtu\.be|xhslink\.com(?:\/a)?|v\.lemon8-app\.com\/al|affiliate-us\.tiktok\.com\/api\/v1\/share|clips\.twitch\.tv)\/)(?!sample)[A-Za-z0-9_-]+/g;

/** Post addresses: what stands before the id, and the id. */
const POSTS: readonly (readonly [RegExp, (id: string) => string])[] = [
  [
    /(instagram\.com\/(?:[\w.]+\/)?(?:p|reel)\/)([\w-]{5,})/g,
    (id) => CODE(id.length),
  ],
  [
    /((?:douyin|iesdouyin)\.com\/(?:share\/)?video\/)(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [
    /(tiktok\.com\/@[\w.]+\/(?:video|photo|collection\/[\w-]*?)[/-])(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [
    /((?:x|twitter)\.com\/(?:[\w]+\/status|i\/status|i\/communities)\/)(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [/(youtube\.com\/watch\?v=)([\w-]{11})/g, () => "sample00001"],
  [/(youtube\.com\/post\/)([\w-]{10,})/g, (id) => CODE(id.length)],
  [/(youtube\.com\/channel\/UC)([\w-]{10,})/g, (id) => CODE(id.length)],
  [
    /(facebook\.com\/(?:[\w.]+\/)?(?:posts|reel|events|groups|marketplace\/item)\/(?:explore\/[\w-]+\/)?)(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [/(weibo\.com\/tv\/show\/\d+:)(\d{6,})/g, (id) => DIGITS(id.length)],
  [
    /(bilibili\.com\/video\/|\b)(BV1(?!sample)[0-9A-Za-z]{9})\b/g,
    () => "BV1sample001",
  ],
  [/(kuaishou\.com\/profile\/)([\w-]{6,})/g, (id) => CODE(id.length)],
  [
    /(toutiao\.com\/(?:article\/|video\/|i))(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [
    /(reddit\.com\/r\/[\w$]+\/comments\/)(?!sample)([a-z0-9]{5,}(?:\/\w+)?)/g,
    () => "sample/sample_post",
  ],
  [/(pipix\.com\/item\/)(\d{6,})/g, (id) => DIGITS(id.length)],
  [/(truthsocial\.com\/@[\w.]+\/posts\/)(\d{6,})/g, (id) => DIGITS(id.length)],
  [/(kick\.com\/[\w.]+\/clips\/clip_)(\w{8,})/g, (id) => CODE(id.length)],
  [/(snapchat\.com\/@[\w.]+\/spotlight\/)([\w-]{8,})/g, () => "sample"],
  [
    /(rumble\.com\/)(v(?!sample)\w{4,}-[\w.-]+\.html(?:\?[\w=&]+)?)/g,
    () => "vsample-video.html",
  ],
  [
    /(soundcloud\.com\/janedoe\/|soundcloud\.com\/(?!janedoe|sample)[\w-]+\/)(?!sample)([\w-]{3,})/g,
    () => "sample",
  ],
  [
    /(pinterest\.com\/(?:ideas\/[\w-]+\/|pin\/))(\d{6,})/g,
    (id) => DIGITS(id.length),
  ],
  [/(cosmos\.so\/e\/)(\d{6,})/g, (id) => DIGITS(id.length)],
  [/(linkedin\.com\/posts\/)(?!sample)([\w%-]{6,})/g, () => "sample-post"],
  [/(linkedin\.com\/pulse\/)(?!sample)([\w%-]{6,})/g, () => "sample-article"],
  [/(linkedin\.com\/jobs\/view\/)(?!9000)([\w%-]{6,})/g, () => DIGITS(10)],
];

/** An address of an account: the site, and the name. */
const PROFILE =
  /((?:\/\/(?:www\.|m\.)?|\bwww\.)(?:instagram\.com\/|tiktok\.com\/@|x\.com\/|twitter\.com\/|facebook\.com\/|youtube\.com\/@|threads\.(?:net|com)\/@|t\.me\/|twitch\.tv\/|reddit\.com\/user\/|kick\.com\/|link\.me\/|lnk\.bio\/|pillar\.io\/|soundcloud\.com\/|pinterest\.com\/|snapchat\.com\/@|amazon\.com\/shop\/))([A-Za-z0-9_.-]+)/g;

/** Keys of an example that say which account, post or record. */
const POINTS_AT =
  "sec_user_ids?|sec_uid|secUid|unique_id|uniqueId|user_?[iI]ds?|o_user_id|uid|author_?[iI]ds?|o_author_id|oAuthorId|starAuthorId|kolId|aweme_ids?|awemeId|item_?[iI]ds?|itemIds?|comment_?[iI]ds?|commentId|root_comment_id|note_id|noteId|post_ids?|postId|tweet_ids?|tweetId|video_id|videoId|media_id|photo_ids?|room_ids?|webcast_id|group_id|mix_?[iI]d|music_id|rest_ids?|channel_id|channelId|id|mid|aid|cid|a_id|c_id|rpid|dynamic_id|code|shortcode|code_or_url|bv_id|bvid|list_id|status_id|community_id|live_id|creator_uid|anchor_id|challengeID|ch_id|hashtag_id|highlight_id|object_?[iI]d|shareObjectId|urn|audio_id|clipId|ad_id|seller_id|page_id|sku_id|short_id|user_unique_id|series_id|collects_id|section_id|audio_canonical_id|audio_cluster_id|activity_id|forum_id|playlist_id|location_id|mcn_id|xsec_token|feedback_id|expansion_token|device_id|iid|uuid|odinId|shop_id|since_id|cell_id|query_id_str|web_id|vid";
/** Ids that follow words which say that they are an example, one or a comma-separated list. */
const EXAMPLE_ID =
  /((?:\b[Ee]\.?g\.,?|\b[Ff]or example|\b[Ee]xamples?\b[^"\n`0-9]{0,24}?|示例[^0-9\n"`]{0,12}?|例如|格式如|\bdefault(?=:\s*(?:\[\s*)?["']))\s*[:：=]?\s*(?:\[\s*)?(?:\\?["'`]|（)?(?:highlight:)?)((?:[0-9a-f]{24}|\d{8,})(?:(?:\\?["'`])?\s*,\s*(?:highlight:)?(?:\\?["'`])?(?:[0-9a-f]{24}|\d{8,})(?:\\?["'`])?)*)/g;
/** `key: value`, as code writes it and as a document inside a description does. */
const KEYED = (keys: string) =>
  new RegExp(
    `((?:(?<![\\w$.-])|(?<=\\\\[nt]))(\\\\?["']?)(?:${keys})\\2\\s*[:=]\\s*)(\\\\?"[^"\\\\\\n]*\\\\?"|\\d+(?![\\w.]))`,
    "g",
  );

/** An id in an example, in its own shape. */
function other(value: string): string {
  // What says what kind of id it is stays, as a parameter's pattern requires.
  const kind = /^(t\d_|highlight:)(.+)$/.exec(value);
  if (kind !== null) return `${kind[1]}${other(kind[2] as string)}`;
  if (PLACEHOLDER.test(value) || ORGANIZATIONS_POSTS.has(value)) return value;
  if (/^[0-9a-f]{24}$/.test(value)) return "000000000000000000000001";
  if (/\d{5}/.test(value))
    return value.replace(/(?<!\d)(?!9000)\d{5,}/g, (run) => DIGITS(run.length));
  // A short code: letters in both cases, or letters with digits.
  if (/^[\w=-]{7,}$/.test(value) && /\d|[a-z][A-Z]/.test(value))
    return CODE(value.length, value);
  return value;
}

const keyed = (text: string, keys: string, make: (value: string) => string) =>
  text.replace(KEYED(keys), (whole, before: string, _quote, value: string) => {
    const quoted = /^(\\?")(.*?)(\\?")$/.exec(value);
    if (quoted === null) return `${before}${make(value)}`;
    const made = make(quoted[2] as string);
    return made === quoted[2]
      ? whole
      : `${before}${quoted[1]}${made}${quoted[3]}`;
  });

/** The text of the file at `file`, a path of the repository, with real examples replaced. */
export function withoutRealExamples(file: string, text: string): string {
  let out = text
    // A login-less account id of Douyin and TikTok.
    .replace(/MS4wLjAB(?![\w-]*sample)[\w-]{8,}/g, "MS4wLjABAAAAsample")
    // What an app copies to share a post: its title, its tags and who is in them.
    .replace(
      /(["'])\d[\d.]*(?::\/)? [^"'\\\n]*(?:复制|打开)[^"'\\\n]*/g,
      "$1Sample share text https://v.douyin.com/sample/",
    )
    .replace(SHORT, "$1sample")
    .replace(/[a-z0-9-]+(\.komi\.io)/gi, "janedoe$1");
  for (const [address, made] of POSTS)
    out = out.replace(address, (whole, before: string, id: string) =>
      PLACEHOLDER.test(id) || ORGANIZATIONS_POSTS.has(id)
        ? whole
        : `${before}${made(id)}`,
    );
  out = out.replace(PROFILE, (whole, before: string, name: string) => {
    const bare = name.replace(/\.+$/, "");
    return ORGANIZATIONS.test(bare) ||
      PAGES.test(bare) ||
      /\.(png|jpg)$/.test(bare)
      ? whole
      : `${before}janedoe${name.slice(bare.length)}`;
  });
  if (!OF_POSTS.test(file)) return out;
  out = out
    // Channel and account ids, wherever they are written.
    .replace(/\bUC(?!sample)[\w-]{22}\b/g, `UC${CODE(22)}`)
    .replace(
      /\bv2_(?!0{6})[0-9a-f]{6,}/g,
      (id) => `v2_${"0".repeat(id.length - 3)}`,
    )
    .replace(/\bsph(?!sample)(?=[A-Za-z]*\d)[A-Za-z0-9]{10,}\b/g, "sphsample")
    .replace(
      /\b(AR|CR)(?!9000)(\d{15,})/g,
      (_, kind, run) => `${kind}${DIGITS(run.length)}`,
    )
    .replace(/\btos-cn-[\w-]+\/(?!sample)\w{8,}/g, "tos-cn-i-sample/sample")
    // Accounts that a vendor's text names without an address.
    .replace(/\b(CozyCraftYT|chaijing2023)\b/g, "janedoe");

  out = keyed(out, POINTS_AT, (value) => value.split(",").map(other).join(","));
  out = keyed(
    out,
    "username|userName|user_name|screen_name|handle|unique_id|uniqueId|nickname|source_user_name|channel_name",
    (value) =>
      // A WeChat Channels account, whose form a parameter's pattern requires.
      value.endsWith("@finder")
        ? "v2_000000000000@finder"
        : value.length < 2 ||
            PLACEHOLDER.test(value) ||
            /^@?(janedoe|jane[-_.]?doe.*)$/i.test(value) ||
            ORGANIZATIONS.test(value.replace(/^@/, ""))
          ? value
          : /^\d+$/.test(value)
            ? other(value)
            : "janedoe",
  );
  out = keyed(out, "first_name", () => "Jane");
  out = keyed(out, "last_name", () => "Doe");
  // What a vendor searched for may name somebody.
  if (file.includes("/generated/"))
    out = keyed(
      out,
      "keyword|keywords|query|q|search_word|search_query",
      (value) =>
        /^(|query|example|cat|AI|food|game|coffee|游戏)$/.test(value)
          ? value
          : "cat",
    );
  // A list of them, which a request's example gives.
  out = out.replace(
    new RegExp(
      `((?<![\\w$.-])(?:${POINTS_AT}|tt_uids)\\\\?["']?\\s*:\\s*\\[)([^\\]\\n]*)`,
      "g",
    ),
    (_, before: string, list: string) =>
      `${before}${list.replace(/(?<![\w.])(?!9000)\d{5,}/g, (run) => DIGITS(run.length))}`,
  );
  // An id that a vendor's text gives as an example. Other long numbers stay: they are the values a
  // parameter takes, such as a category's.
  return out.replace(EXAMPLE_ID, (_, before: string, ids: string) => {
    const made = ids.replace(
      /(?<![\w.])(?!9000|0{5})(?!\d+\.)(?:[0-9a-f]{24}|\d{8,})(?![\w])/g,
      (id) =>
        ORGANIZATIONS_POSTS.has(id)
          ? id
          : /[a-f]/.test(id)
            ? "000000000000000000000001"
            : DIGITS(id.length),
    );
    return `${before}${made}`;
  });
}
