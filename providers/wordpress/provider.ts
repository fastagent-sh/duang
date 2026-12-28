import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// WordPress REST API v2 via WordPress.com & Jetpack (`https://public-api.wordpress.com/wp/v2/sites/{site}`):
// works for both WordPress.com sites and self-hosted WordPress sites connected via Jetpack, using
// WordPress.com OAuth 2.0 (team-owned OAuth app). Covers posts, pages, categories, tags, comments,
// media metadata, site search, and authors. Excludes permanent `force=true` deletion, plugin/theme
// installation, and site settings/credential endpoints.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const WP_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const totalPagesHeader = response.headers["x-wp-totalpages"];
    const totalPages =
      typeof totalPagesHeader === "string" ? Number(totalPagesHeader) : NaN;
    const currentPage =
      typeof input.query.page === "number" ? input.query.page : 1;
    if (!Number.isFinite(totalPages) || currentPage >= totalPages) return null;
    return {
      query: { ...input.query, page: currentPage + 1 },
    };
  },
};

const SITE_PATH = {
  type: "object",
  required: ["site"],
  properties: {
    site: {
      type: "string",
      minLength: 1,
      description:
        "WordPress site domain (e.g. `blog.example.com`) or numeric Jetpack/WordPress.com site ID.",
    },
  },
  additionalProperties: false,
} as const;

const SITE_ID_PATH = {
  type: "object",
  required: ["site", "id"],
  properties: {
    site: SITE_PATH.properties.site,
    id: { type: "string", pattern: "^\\d+$" },
  },
  additionalProperties: false,
} as const;

const CONTENT_LIST_QUERY = {
  type: "object",
  properties: {
    page: { type: "integer", minimum: 1 },
    per_page: { type: "integer", minimum: 1, maximum: 100 },
    search: { type: "string" },
    status: { type: "string" },
    slug: { type: "string" },
    order: { type: "string", enum: ["asc", "desc"] },
    orderby: { type: "string" },
    context: { type: "string", enum: ["view", "embed", "edit"] },
  },
} as const;

const POST_BODY = {
  type: "object",
  properties: {
    title: { type: "string" },
    content: { type: "string" },
    excerpt: { type: "string" },
    status: {
      type: "string",
      enum: ["publish", "future", "draft", "pending", "private"],
    },
    slug: { type: "string" },
    date: { type: "string" },
    categories: { type: "array", items: { type: "integer" } },
    tags: { type: "array", items: { type: "integer" } },
    featured_media: { type: "integer" },
    meta: { type: "object" },
  },
  additionalProperties: true,
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Posts ─────────────────────────────────────────────────────────────
  {
    name: "list-posts",
    meta: {
      group: "Posts",
      summary: "List WordPress posts with search, status, and pagination.",
      description:
        "Lists posts on `site`. Filter by `search`, `status` (`publish`, `draft`, `future`, `pending`, `private`), `categories`, `tags`, or `slug`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            ...CONTENT_LIST_QUERY.properties,
            categories: { type: "string" },
            tags: { type: "string" },
            author: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/posts" },
    pagination: WP_PAGINATION,
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          query: { per_page: 20, status: "publish" },
        },
      },
    ],
  },
  {
    name: "get-post",
    meta: {
      group: "Posts",
      summary: "Retrieve one WordPress post by numeric ID.",
      description:
        'Returns title, HTML content, excerpt, status, categories, tags, slug, and canonical URL for post `id`. Use `context: "edit"` to read raw block markup.',
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_ID_PATH,
        query: {
          type: "object",
          properties: {
            context: { type: "string", enum: ["view", "embed", "edit"] },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/posts/{id}" },
    examples: [
      { input: { path: { site: "example.wordpress.com", id: "42" } } },
    ],
  },
  {
    name: "create-post",
    meta: {
      group: "Posts",
      summary:
        "Create a new WordPress blog post (draft, scheduled, or published).",
      description:
        'Creates a post on `site`. Default `status` is `draft` when omitted; set `status: "publish"` to publish immediately.',
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: { path: SITE_PATH, body: POST_BODY },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/posts" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          body: {
            title: "Q2 Product Update",
            content: "<p>Draft release notes for Q2.</p>",
            status: "draft",
          },
        },
      },
    ],
  },
  {
    name: "update-post",
    meta: {
      group: "Posts",
      summary: "Update title, content, status, categories, or tags of a post.",
      description:
        "Partially updates an existing WordPress post `id` on `site`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: { path: SITE_ID_PATH, body: POST_BODY },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/posts/{id}" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com", id: "42" },
          body: { status: "publish" },
        },
      },
    ],
  },

  // ── Pages ─────────────────────────────────────────────────────────────
  {
    name: "list-pages",
    meta: {
      group: "Pages",
      summary: "List WordPress static pages with search and status filters.",
      description: "Lists pages on `site` with pagination.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: SITE_PATH, query: CONTENT_LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/pages" },
    pagination: WP_PAGINATION,
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          query: { per_page: 20 },
        },
      },
    ],
  },
  {
    name: "get-page",
    meta: {
      group: "Pages",
      summary: "Retrieve one WordPress page by numeric ID.",
      description:
        "Returns title, content, parent ID, slug, and status for page `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_ID_PATH,
        query: {
          type: "object",
          properties: {
            context: { type: "string", enum: ["view", "embed", "edit"] },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/pages/{id}" },
    examples: [
      { input: { path: { site: "example.wordpress.com", id: "10" } } },
    ],
  },
  {
    name: "create-page",
    meta: {
      group: "Pages",
      summary: "Create a new WordPress page.",
      description:
        "Creates a landing or documentation page on `site` (defaults to `draft` when `status` is omitted).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: SITE_PATH,
        body: {
          type: "object",
          properties: {
            title: { type: "string" },
            content: { type: "string" },
            excerpt: { type: "string" },
            status: {
              type: "string",
              enum: ["publish", "future", "draft", "pending", "private"],
            },
            slug: { type: "string" },
            parent: { type: "integer" },
            menu_order: { type: "integer" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/pages" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          body: {
            title: "Pricing FAQ",
            content: "<p>Draft FAQ.</p>",
            status: "draft",
          },
        },
      },
    ],
  },
  {
    name: "update-page",
    meta: {
      group: "Pages",
      summary:
        "Update title, content, or status of an existing WordPress page.",
      description: "Partially updates page `id` on `site`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: SITE_ID_PATH,
        body: {
          type: "object",
          properties: {
            title: { type: "string" },
            content: { type: "string" },
            status: {
              type: "string",
              enum: ["publish", "future", "draft", "pending", "private"],
            },
            slug: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/pages/{id}" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com", id: "10" },
          body: { status: "publish" },
        },
      },
    ],
  },

  // ── Taxonomy ──────────────────────────────────────────────────────────
  {
    name: "list-categories",
    meta: {
      group: "Taxonomy",
      summary: "List WordPress categories and post counts.",
      description:
        "Lists categories on `site` with IDs, slugs, parents, and post counts.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
            search: { type: "string" },
            hide_empty: { type: "boolean" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/categories" },
    pagination: WP_PAGINATION,
    examples: [{ input: { path: { site: "example.wordpress.com" } } }],
  },
  {
    name: "create-category",
    meta: {
      group: "Taxonomy",
      summary: "Create a new WordPress category.",
      description:
        "Adds a category (`name`, optional `slug`, `description`, `parent`) on `site`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: SITE_PATH,
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", minLength: 1 },
            slug: { type: "string" },
            description: { type: "string" },
            parent: { type: "integer" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/categories" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          body: { name: "Release Notes", slug: "release-notes" },
        },
      },
    ],
  },
  {
    name: "list-tags",
    meta: {
      group: "Taxonomy",
      summary: "List WordPress tags and usage counts.",
      description:
        "Lists tags on `site` with IDs, names, slugs, and post counts.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
            search: { type: "string" },
            hide_empty: { type: "boolean" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/tags" },
    pagination: WP_PAGINATION,
    examples: [{ input: { path: { site: "example.wordpress.com" } } }],
  },
  {
    name: "create-tag",
    meta: {
      group: "Taxonomy",
      summary: "Create a new WordPress tag.",
      description:
        "Adds a tag (`name`, optional `slug`, `description`) on `site`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: SITE_PATH,
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string", minLength: 1 },
            slug: { type: "string" },
            description: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/tags" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          body: { name: "AI Agents", slug: "ai-agents" },
        },
      },
    ],
  },

  // ── Comments ──────────────────────────────────────────────────────────
  {
    name: "list-comments",
    meta: {
      group: "Comments",
      summary: "List comments on a WordPress site or specific post.",
      description:
        "Returns comments filtered by optional `post` ID, `status` (`approve`, `hold`, `spam`), or `search`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
            post: { type: "string" },
            status: { type: "string" },
            search: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/comments" },
    pagination: WP_PAGINATION,
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          query: { status: "hold", per_page: 20 },
        },
      },
    ],
  },
  {
    name: "update-comment",
    meta: {
      group: "Comments",
      summary: "Moderate or edit an existing WordPress comment.",
      description:
        "Updates comment `status` (`approved`, `hold`, `spam`) or `content` for comment `id`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: SITE_ID_PATH,
        body: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["approved", "hold", "spam"] },
            content: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/wp/v2/sites/{site}/comments/{id}" },
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com", id: "108" },
          body: { status: "approved" },
        },
      },
    ],
  },

  // ── Media, Search & Users ─────────────────────────────────────────────
  {
    name: "list-media",
    meta: {
      group: "Media & Site",
      summary:
        "List media library items (images, documents, videos) on a site.",
      description:
        "Returns media IDs, source URLs, alt text, MIME types, and dimensions.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
            search: { type: "string" },
            media_type: {
              type: "string",
              enum: ["image", "video", "text", "application", "audio"],
            },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/media" },
    pagination: WP_PAGINATION,
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          query: { media_type: "image", per_page: 20 },
        },
      },
    ],
  },
  {
    name: "search-site",
    meta: {
      group: "Media & Site",
      summary:
        "Search posts, pages, and taxonomy terms across a WordPress site.",
      description:
        "Runs full-text site search (`search`) with optional `type` (`post`, `term`, `post-format`) and `subtype`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path", "query"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          required: ["search"],
          properties: {
            search: { type: "string", minLength: 1 },
            type: { type: "string", enum: ["post", "term", "post-format"] },
            subtype: { type: "string" },
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/search" },
    pagination: WP_PAGINATION,
    examples: [
      {
        input: {
          path: { site: "example.wordpress.com" },
          query: { search: "pricing", per_page: 10 },
        },
      },
    ],
  },
  {
    name: "list-users",
    meta: {
      group: "Media & Site",
      summary: "List authors and editors on a WordPress site.",
      description: "Lists users with IDs, display names, and slugs on `site`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: SITE_PATH,
        query: {
          type: "object",
          properties: {
            page: { type: "integer", minimum: 1 },
            per_page: { type: "integer", minimum: 1, maximum: 100 },
            search: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/wp/v2/sites/{site}/users" },
    pagination: WP_PAGINATION,
    examples: [{ input: { path: { site: "example.wordpress.com" } } }],
  },
];

export const wordpress: ProviderDefinition = {
  name: "wordpress",
  meta: {
    title: "WordPress",
    topics: ["content"],
    kind: "app",
    logo,
    summary:
      "A team's WordPress CMS (WordPress.com & Jetpack): draft and publish posts and pages, manage categories, tags, comments and media library.",
    homepage: "https://wordpress.com",
    documentation: "https://developer.wordpress.org/rest-api/reference/",
    ask: [
      {
        say: "List our 20 most recent published WordPress posts.",
        operation: "list-posts",
      },
      {
        say: "Create a new WordPress draft post from this SEO outline.",
        operation: "create-post",
      },
      {
        say: "Show pending comments awaiting moderation on our WordPress blog.",
        operation: "list-comments",
      },
    ],
    limits: [
      "Targets WordPress.com and Jetpack-connected self-hosted WordPress sites through `public-api.wordpress.com/wp/v2/sites/{site}`.",
      'Setting `status: "publish"` on `create-post`, `update-post`, `create-page`, or `update-page` publishes immediately to your live site; omit `status` or use `draft` for review.',
      "Permanent deletion (`force=true`), plugin/theme management, and site settings/credential endpoints are excluded.",
    ],
    keySource: {
      url: "https://developer.wordpress.com/apps/",
      steps: [
        "Create or select a Web application in the WordPress.com Developer Portal (works for WordPress.com and Jetpack-connected self-hosted sites).",
        "Add your Duang OAuth callback URL (`https://duang.ai/connect/callback` or your self-hosted `/connect/callback`) as the Redirect URL.",
        "Save the app's Client ID and Client Secret once on the Duang connect page, then authorize your WordPress account in the browser.",
      ],
    },
  },
  hosts: ["https://public-api.wordpress.com"],
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "wordpress",
      authorizeUrl: "https://public-api.wordpress.com/oauth2/authorize",
      tokenUrl: "https://public-api.wordpress.com/oauth2/token",
      scopes: ["global"],
      pkce: false,
      clientAuth: "body",
      clientOwnership: "team",
      account: {
        url: "https://public-api.wordpress.com/rest/v1.1/me",
        subject: (account) => at(account, "ID"),
        label: (account) =>
          at(account, "email") ??
          at(account, "username") ??
          at(account, "display_name"),
        avatar: (account) => at(account, "avatar_URL"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations,
};
