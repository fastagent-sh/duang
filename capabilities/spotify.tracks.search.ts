import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Spotify tracks has in common: query and optional limit in, and
// matching tracks with id, name, url, album and duration_ms out.
export const spotifyTracksSearch: CapabilityDefinition = {
  name: "spotify.tracks.search",
  meta: {
    title: "Search Spotify tracks",
    topics: ["content"],
    subject: "spotify",
    summary:
      "Search Spotify tracks by keyword with track IDs, names, albums, durations and Spotify URLs.",
    description:
      "Asks the providers that serve it, one after another, for Spotify tracks matching `query`, up to `limit` tracks (20 unless another is given). Returns `tracks`, each with `id`, `name`, `url`, and where available `album` and `duration_ms`. A query with no tracks ends with no result.",
    notes: ["Requires no Spotify user login or developer app."],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      tracks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            url: { type: "string" },
            album: { type: "string" },
            duration_ms: { type: "integer" },
          },
          required: ["id", "name", "url"],
        },
      },
    },
    required: ["tracks"],
  },
  examples: [{ input: { query: "lofi", limit: 10 } }],
};
