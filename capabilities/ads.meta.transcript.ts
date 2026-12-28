import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const adsMetaTranscript: CapabilityDefinition = {
  name: "ads.meta.transcript",
  meta: {
    title: "Get a Meta video ad's transcript",
    topics: ["ads"],
    subject: "meta-ads",
    summary:
      "Extract spoken script transcript from a Meta Ad Library video ad by ad ID.",
    description:
      "Extract spoken script transcript from a Meta Ad Library video ad by ad ID.",
  },
  examples: [{ input: { ad_id: "1287846322525076" } }],
  input: {
    type: "object",
    properties: {
      ad_id: {
        type: "string",
        minLength: 1,
        description: "Meta Ad Library ad_archive_id.",
      },
    },
    required: ["ad_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      ad_id: { type: "string" },
      url: { type: "string" },
      text: { type: "string", minLength: 1 },
    },
    required: ["text"],
    additionalProperties: false,
  },
};
