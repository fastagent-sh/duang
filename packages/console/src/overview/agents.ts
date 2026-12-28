/** The name this deployment is added under in an agent's list of MCP servers. */
export const SERVER_NAME = "duang";

/** The address of this deployment's MCP server, from the address the console is served at. */
export function mcpUrl(origin: string): string {
  return `${origin}/mcp`;
}

/** What an MCP client reads to know the server: its address, and nothing else. */
const serverConfig = (origin: string) => ({ url: mcpUrl(origin) });

/**
 * The link that adds the server to Cursor. Cursor takes the server's configuration as JSON in
 * base64, and the name beside it (https://cursor.com/docs/mcp/install-links).
 */
export function cursorLink(origin: string): string {
  const config = btoa(JSON.stringify(serverConfig(origin)));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(config)}`;
}

/** What VS Code is given to add the server: its name, the kind of server, and its address. */
function vscodeServer(origin: string) {
  return { name: SERVER_NAME, type: "http", ...serverConfig(origin) };
}

/** The link that adds the server to VS Code (https://code.visualstudio.com/api/extension-guides/ai/mcp). */
export function vscodeLink(origin: string): string {
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify(vscodeServer(origin)))}`;
}

/**
 * The link that opens Claude's form for a custom connector with the name and the address filled
 * in (https://claude.com/docs/connectors/building/directory-vs-custom). It only fills the form:
 * the person still reviews it.
 */
export function claudeLink(origin: string): string {
  return `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${SERVER_NAME}&connectorUrl=${encodeURIComponent(mcpUrl(origin))}`;
}

/** The command that adds the server to Claude Code, for the person. */
export const claudeCodeCommand = (origin: string) =>
  `claude mcp add --transport http --scope user ${SERVER_NAME} ${mcpUrl(origin)}`;

/** The command that adds the server to Codex. */
export const codexCommand = (origin: string) =>
  `codex mcp add ${SERVER_NAME} --url ${mcpUrl(origin)}`;

/** The command that has Codex sign in to the server it has added. */
export const codexSignInCommand = `codex mcp login ${SERVER_NAME}`;

/** The command that adds the server to Pi. */
export const piCommand = (origin: string) =>
  `pi mcp add ${SERVER_NAME} --exposure direct --url ${mcpUrl(origin)}`;

/** The command that has Pi sign in to the server it has added. */
export const piSignInCommand = `pi mcp login ${SERVER_NAME}`;

/** The command that adds the server to VS Code. */
export const vscodeCommand = (origin: string) =>
  `code --add-mcp '${JSON.stringify(vscodeServer(origin))}'`;

/** What `~/.cursor/mcp.json` holds for the server, beside any others there. */
export const cursorConfig = (origin: string) => ({
  mcpServers: { [SERVER_NAME]: serverConfig(origin) },
});

/**
 * The link that opens Claude Code with a request written in its prompt box
 * (https://code.claude.com/docs/en/deep-links). Nothing is sent until the person presses Enter.
 */
export function claudeCodeLink(origin: string): string {
  const prompt = [
    `Add the ${SERVER_NAME} MCP server to Claude Code for me by running:`,
    claudeCodeCommand(origin),
    `Then tell me to run /mcp, choose ${SERVER_NAME} and choose Authenticate, so that I can approve it in my browser.`,
  ].join("\n");
  return `claude-cli://open?q=${encodeURIComponent(prompt)}`;
}

/** Something to copy and run or paste. */
export interface Snippet {
  readonly label: string;
  readonly text: string;
}

/** A value to paste into a form, with what the form calls it. */
export interface Field {
  readonly label: string;
  readonly value: string;
}

/** What the person does in a step, besides reading it. */
export type Action =
  /** Click a button that opens the client with this deployment filled in, or where to add it. */
  | {
      readonly kind: "link";
      readonly label: string;
      readonly href: string;
      /** Opens a page of its own, not a program on the computer. */
      readonly external?: true;
    }
  /** Paste these into the client's form. */
  | { readonly kind: "fields"; readonly fields: readonly Field[] }
  /** Run this in a terminal. */
  | { readonly kind: "snippet"; readonly snippet: Snippet };

/** One thing to do, said as the client shows it, so that it is found there. */
export interface Step {
  readonly title: string;
  readonly detail?: string;
  readonly action?: Action;
}

/**
 * How a person adds this deployment to a client. The words are those of the client's own screens
 * and not ours: a person knows the tool they use, not what an agent or an MCP server is. Every
 * client signs in through the server's own OAuth, so none of them is given a key.
 */
export interface Client {
  readonly id: string;
  /** What the person knows the client as. */
  readonly name: string;
  readonly steps: readonly Step[];
  /** What has to be so for the steps to work, said once after them. */
  readonly caveat?: string;
  /** For someone who would rather set it up themselves. */
  readonly byHand: readonly Snippet[];
}

/** The server the command line uses when it is told of none, and so the one it need not be told of. */
const HOSTED_ORIGIN = "https://api.duang.ai";

/**
 * How a person sets up the command line, for an agent that runs shell commands. Signing in keeps
 * the server, so later commands need not name it; nothing else tells an agent in a later session
 * that the command is there, so the last step is said to the agent, to keep.
 */
export function commandLineSteps(
  origin: string,
  locale: "en" | "zh-cn" = "en",
): readonly Step[] {
  const zh = locale === "zh-cn";
  const login =
    origin === HOSTED_ORIGIN
      ? "duang login"
      : `duang login --api-url ${origin}`;
  return [
    {
      title: zh ? "安装命令行工具" : "Install the command",
      detail: zh
        ? "需要 Node.js 20 或以上版本。"
        : "It needs Node.js 20 or later.",
      action: {
        kind: "snippet",
        snippet: {
          label: zh ? "安装命令" : "Install command",
          text: "npm install -g @duang-ai/cli",
        },
      },
    },
    {
      title: zh ? "登录" : "Sign in",
      detail: zh
        ? "浏览器会打开，选择团队并批准。"
        : "Your browser opens: choose the team and approve.",
      action: {
        kind: "snippet",
        snippet: { label: zh ? "登录命令" : "Sign-in command", text: login },
      },
    },
    {
      title: zh ? "告诉你的 Agent" : "Tell your agent",
      detail: zh
        ? "发给它，它会记下来，以后的会话也知道。"
        : "Send it this, and it keeps it for later sessions.",
      action: {
        kind: "snippet",
        snippet: {
          label: zh ? "发给 Agent 的话" : "What to tell your agent",
          text: zh
            ? "`duang` 命令可以为我的团队调用数据和网络服务，用法见 `duang --help`。把这句话写进你的 AGENTS.md 或 CLAUDE.md。"
            : "The `duang` command calls data and web services for my team; `duang --help` says how. Write this in your AGENTS.md or CLAUDE.md.",
        },
      },
    },
  ];
}

/** The clients that take a remote MCP server, in the order they are offered: the coding tools first. */
export function clients(
  origin: string,
  locale: "en" | "zh-cn" = "en",
): readonly Client[] {
  const zh = locale === "zh-cn";
  const url = mcpUrl(origin);
  const fields: Action = {
    kind: "fields",
    fields: [
      { label: zh ? "名称" : "Name", value: SERVER_NAME },
      { label: zh ? "地址" : "Address", value: url },
    ],
  };
  const approve = zh
    ? "浏览器会自动打开授权确认页面。"
    : "Your browser opens for you to approve it.";
  return [
    {
      id: "claude-code",
      name: "Claude Code",
      steps: [
        {
          title: zh ? "点击下方按钮" : "Click the button",
          action: {
            kind: "link",
            label: zh ? "在 Claude Code 中打开" : "Open in Claude Code",
            href: claudeCodeLink(origin),
          },
        },
        {
          title: zh ? "按回车发送" : "Press Enter",
          detail: zh
            ? `提示词已自动填好，Claude Code 会为你添加 ${SERVER_NAME}。`
            : `A message is already typed for you. Claude Code adds ${SERVER_NAME}.`,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `输入 /mcp，选择 ${SERVER_NAME}，再选择 Authenticate。${approve}`
            : `Type /mcp, choose ${SERVER_NAME}, then choose Authenticate. ${approve}`,
        },
      ],
      caveat: zh
        ? "前提是当前电脑已至少启动过一次 Claude Code。"
        : "Claude Code needs to have been opened once on this computer.",
      byHand: [
        {
          label: zh ? "Claude Code 命令" : "Claude Code command",
          text: claudeCodeCommand(origin),
        },
      ],
    },
    {
      id: "codex",
      name: "Codex",
      steps: [
        {
          title: zh ? "打开 Codex" : "Open Codex",
          action: {
            kind: "link",
            label: zh ? "打开 Codex" : "Open Codex",
            href: "codex://launch",
          },
        },
        {
          title: zh ? "打开 Plugins" : "Open Plugins",
          detail: zh
            ? "点击左侧栏的插头图标（悬停显示 Plugins）。"
            : "Click the plug icon in the left bar (hovering shows Plugins).",
        },
        {
          title: zh
            ? "点击 Add，再点击 Add custom MCP server"
            : "Click Add, then Add custom MCP server",
          detail: zh
            ? "将以下信息粘贴到表单中："
            : "Paste these into the form:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `Codex 会提示登录。${approve}`
            : `Codex asks you to sign in. ${approve}`,
        },
      ],
      caveat: zh
        ? "该步骤适用于 Codex 桌面端；如果在终端中使用 Codex，请展开下方手动配置。"
        : "This opens the Codex app. If you use Codex in a terminal, set it up yourself instead.",
      byHand: [
        {
          label: zh ? "Codex 添加命令" : "Codex command",
          text: codexCommand(origin),
        },
        {
          label: zh ? "Codex 登录命令" : "Codex sign-in command",
          text: codexSignInCommand,
        },
      ],
    },
    {
      id: "claude",
      name: "Claude",
      steps: [
        {
          title: zh ? "点击下方按钮" : "Click the button",
          action: {
            kind: "link",
            label: zh ? "添加到 Claude" : "Add to Claude",
            href: claudeLink(origin),
            external: true,
          },
        },
        {
          title: zh ? "核对并添加" : "Check it and add it",
          detail: zh
            ? `Claude 已自动填入 ${SERVER_NAME} 与服务端点地址。`
            : `Claude shows ${SERVER_NAME} and its address, already filled in.`,
        },
        { title: zh ? "登录授权" : "Sign in", detail: approve },
      ],
      caveat: zh
        ? "Team 或 Enterprise 套餐需由组织所有者添加。若登录 Claude 后表单为空，再次点击上方按钮即可。"
        : "On a Team or Enterprise plan, an owner of your organization has to add it. If the form comes up empty after you sign in to Claude, click the button again.",
      byHand: [],
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      steps: [
        {
          title: zh ? "在 ChatGPT 中打开 Plugins" : "Open Plugins in ChatGPT",
          action: {
            kind: "link",
            label: zh ? "打开 ChatGPT" : "Open ChatGPT",
            href: "https://chatgpt.com/plugins",
            external: true,
          },
        },
        {
          title: zh
            ? "点击 +，再点击 Add custom MCP server"
            : "Click +, then Add custom MCP server",
          detail: zh
            ? "将以下信息粘贴到表单中："
            : "Paste these into the form:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `ChatGPT 会提示登录。${approve}`
            : `ChatGPT asks you to sign in. ${approve}`,
        },
      ],
      caveat: zh
        ? "Business 或 Enterprise 工作空间需由管理员完成添加。"
        : "On a Business or Enterprise workspace, an admin has to do this.",
      byHand: [],
    },
    {
      id: "cursor",
      name: "Cursor",
      steps: [
        {
          title: zh ? "点击下方按钮" : "Click the button",
          action: {
            kind: "link",
            label: zh ? "添加到 Cursor" : "Add to Cursor",
            href: cursorLink(origin),
          },
        },
        {
          title: zh ? "在 Cursor 中确认" : "Confirm in Cursor",
          detail: zh
            ? `Cursor 会自动显示预填好的 ${SERVER_NAME} 配置。`
            : `Cursor shows ${SERVER_NAME}, already filled in.`,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `在 Cursor 提示时登录。${approve}`
            : `When Cursor asks. ${approve}`,
        },
      ],
      byHand: [
        {
          label: zh
            ? "Cursor 配置（写入 ~/.cursor/mcp.json）"
            : "Cursor configuration, for ~/.cursor/mcp.json",
          text: JSON.stringify(cursorConfig(origin), null, 2),
        },
      ],
    },
    {
      id: "vscode",
      name: "VS Code",
      steps: [
        {
          title: zh ? "点击下方按钮" : "Click the button",
          action: {
            kind: "link",
            label: zh ? "添加到 VS Code" : "Add to VS Code",
            href: vscodeLink(origin),
          },
        },
        {
          title: zh ? "在 VS Code 中确认" : "Confirm in VS Code",
          detail: zh
            ? `VS Code 会自动显示预填好的 ${SERVER_NAME} 配置。`
            : `VS Code shows ${SERVER_NAME}, already filled in.`,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `在 VS Code 提示时登录。${approve}`
            : `When VS Code asks. ${approve}`,
        },
      ],
      byHand: [
        {
          label: zh ? "VS Code 命令" : "VS Code command",
          text: vscodeCommand(origin),
        },
      ],
    },
    {
      id: "pi",
      name: "Pi",
      steps: [
        {
          title: zh ? "在终端运行以下命令" : "Run this in a terminal",
          action: {
            kind: "snippet",
            snippet: {
              label: zh ? "Pi 添加命令" : "Pi command",
              text: piCommand(origin),
            },
          },
        },
        {
          title: zh ? "再运行登录命令" : "Then this, to sign in",
          detail: approve,
          action: {
            kind: "snippet",
            snippet: {
              label: zh ? "Pi 登录命令" : "Pi sign-in command",
              text: piSignInCommand,
            },
          },
        },
      ],
      caveat: zh
        ? "已在运行中的 Pi 会话请输入 /reload 生效。"
        : "In a Pi session that is already open, type /reload.",
      byHand: [],
    },
    {
      id: "openclaw",
      name: "OpenClaw",
      steps: [
        {
          title: zh ? "添加远程 MCP 服务" : "Add the remote MCP server",
          detail: zh
            ? "将以下信息填入 OpenClaw 的 MCP 配置："
            : "Paste these into your OpenClaw MCP configuration:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按 OpenClaw 提示登录。${approve}`
            : `When OpenClaw asks. ${approve}`,
        },
      ],
      byHand: [],
    },
    {
      id: "opencode",
      name: "OpenCode",
      steps: [
        {
          title: zh ? "添加远程 MCP 服务" : "Add the remote MCP server",
          detail: zh
            ? "在 OpenCode 中新增远程 MCP 配置并填入以下值："
            : "Add a remote MCP entry in OpenCode with these values:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按 OpenCode 提示登录。${approve}`
            : `When OpenCode asks. ${approve}`,
        },
      ],
      byHand: [],
    },
    {
      id: "grok",
      name: "Grok Bot",
      steps: [
        {
          title: zh ? "添加远程 MCP 服务" : "Add the remote MCP server",
          detail: zh
            ? "将以下信息粘贴到 Grok Bot 工具设置中："
            : "Paste these into your Grok Bot tool settings:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按 Grok Bot 提示登录。${approve}`
            : `When Grok Bot asks. ${approve}`,
        },
      ],
      byHand: [],
    },
    {
      id: "antigravity",
      name: "Antigravity",
      steps: [
        {
          title: zh ? "添加远程 MCP 服务" : "Add the remote MCP server",
          detail: zh
            ? "将以下信息粘贴到 Antigravity 的 MCP 配置中："
            : "Paste these into your Antigravity MCP configuration:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按 Antigravity 提示登录。${approve}`
            : `When Antigravity asks. ${approve}`,
        },
      ],
      byHand: [],
    },
    {
      id: "hermes",
      name: "Hermes",
      steps: [
        {
          title: zh ? "添加远程 MCP 服务" : "Add the remote MCP server",
          detail: zh
            ? "将以下信息粘贴到 Hermes 的 MCP 配置中："
            : "Paste these into your Hermes MCP configuration:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按 Hermes 提示登录。${approve}`
            : `When Hermes asks. ${approve}`,
        },
      ],
      byHand: [],
    },
    {
      id: "other",
      name: zh ? "其他客户端" : "Other",
      steps: [
        {
          title: zh ? "打开客户端设置" : "Open your tool's settings",
          detail: zh
            ? "找到添加 MCP 服务或连接器的入口，须支持远程 HTTP（Streamable HTTP）协议。"
            : "Find where it adds an MCP server or a connector. It must be one that is reached over the web (streamable HTTP).",
        },
        {
          title: zh ? "新增连接" : "Add a new one",
          detail: zh ? "填入以下信息：" : "Paste these:",
          action: fields,
        },
        {
          title: zh ? "登录授权" : "Sign in",
          detail: zh
            ? `按客户端提示完成登录。${approve}`
            : `When it asks. ${approve}`,
        },
      ],
      byHand: [],
    },
  ];
}
