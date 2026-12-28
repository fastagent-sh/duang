import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that looks up a WeChat Official Account by name has in common: account name
// in, and name, wxid, biz ID, account type, description and avatar out.
export const wechatAccountGet: CapabilityDefinition = {
  name: "wechat.account.get",
  meta: {
    title: "Get a WeChat Official Account's profile",
    topics: ["social"],
    subject: "wechat",
    summary:
      "Look up a WeChat Official Account by name to get its wxid, biz ID, type, bio and avatar.",
    description:
      "Asks the providers that serve it, one after another, for basic profile details of the WeChat Official Account named `name` (such as `微信派`). Returns `name`, and where available `wxid`, `biz`, `account_type`, `description` and `image_url`. An unknown account ends with no result.",
    notes: ["Supports exact WeChat Official Account names."],
  },
  input: {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1 },
    },
    required: ["name"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      name: { type: "string" },
      wxid: { type: "string" },
      biz: { type: "string" },
      account_type: { type: "string" },
      description: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["name"],
  },
  examples: [{ input: { name: "微信派" } }],
};
