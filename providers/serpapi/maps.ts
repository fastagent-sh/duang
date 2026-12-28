import { at, type OperationDefinition } from "@duang-ai/engine/definition";
import { engineOperation } from "./engine";

const LANGUAGE = { type: "string", minLength: 2, maxLength: 5 } as const;
const COUNTRY = { type: "string", minLength: 2, maxLength: 2 } as const;

export const mapsOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "maps-search",
    engine: "google_maps",
    fixed: { type: "search" },
    summary: "Places on Google Maps that match a query, as JSON.",
    description:
      'Searches Google Maps and returns the places it finds: name, address, rating, reviews, coordinates and the identifiers (`place_id`, `data_id`, `data_cid`) that `maps-place` takes. Give `ll` to search around a point: `@` then latitude, longitude and a zoom, such as `@40.7455096,-74.0083012,14z`; `nearby` asks for results closer to it, which suits a query that says "near me". `min_rating`, `open_state` and the others filter. Pages are of twenty, and the `next_page` of the answer is the request for the next.',
    notes: [
      "SerpApi recommends at most six pages (`start` up to 100) of a search: Google Maps itself stops there, and later pages repeat or drift.",
    ],
    examples: [
      { input: { q: "coffee" } },
      {
        input: {
          q: "coffee",
          ll: "@40.7455096,-74.0083012,14z",
          min_rating: "4.5",
          open_state: "now",
        },
      },
    ],
    capability: {
      name: "google.serp.maps",
      input: (asked) => ({
        q: asked.query,
        gl: asked.country,
        hl: asked.language,
        ll: asked.ll,
      }),
      output: ({ response }) => ({
        places: at(response.body, "local_results"),
      }),
    },
    properties: {
      q: { type: "string", minLength: 1 },
      ll: { type: "string", pattern: "^@-?[0-9.]+,-?[0-9.]+,[0-9.]+[zm]$" },
      nearby: { type: "boolean" },
      hl: LANGUAGE,
      gl: COUNTRY,
      google_domain: { type: "string", minLength: 1 },
      min_rating: { enum: ["2.0", "2.5", "3.0", "3.5", "4.0", "4.5"] },
      open_state: { enum: ["now", "24h"] },
      start: { type: "integer", minimum: 0 },
    },
    required: ["q"],
    results: {
      key: "local_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          place_id: { type: "string" },
          data_cid: { type: "string" },
        },
        required: ["title"],
      },
    },
    pagination: { by: "start", step: 20 },
  }),
  engineOperation({
    name: "maps-place",
    engine: "google_maps",
    fixed: { type: "place" },
    summary: "One place on Google Maps, in full, as JSON.",
    description:
      "Returns what Google Maps has on one place: its name, address, phone, website, rating, hours, popular times and coordinates. Name it by `place_id` or by `data_cid`, either of which `maps-search` returns for each place; one of them is needed, and not both.",
    examples: [{ input: { place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4" } }],
    properties: {
      place_id: { type: "string", minLength: 1 },
      data_cid: { type: "string", minLength: 1 },
      hl: LANGUAGE,
      gl: COUNTRY,
    },
    rules: {
      oneOf: [{ required: ["place_id"] }, { required: ["data_cid"] }],
    },
    results: {
      key: "place_results",
      kind: "object",
      item: {
        type: "object",
        properties: { title: { type: "string" } },
        required: ["title"],
      },
    },
  }),
];
