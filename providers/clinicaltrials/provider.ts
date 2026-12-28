import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import searchStudiesFixture from "./fixtures/search-studies.json" with {
  type: "json",
};
import { logo } from "./logo";

// ClinicalTrials.gov (US National Library of Medicine) provides an official public REST v2 API
// (`clinicaltrials.gov/api/v2/studies`) with no API key required (`anonymous`).

const ORIGIN = "https://clinicaltrials.gov";

function textList(raw: Json | undefined): string[] | undefined {
  const items = listOf(raw).flatMap((v) => {
    const t = textOf(v);
    return t === undefined ? [] : [t];
  });
  return items.length === 0 ? undefined : items;
}

const searchStudies: OperationDefinition = {
  name: "search-studies",
  meta: {
    summary: "Search registered clinical trials on ClinicalTrials.gov",
    description:
      "Queries `clinicaltrials.gov/api/v2/studies` by search term (`query.term`), condition, intervention, or sponsor, returning NCT IDs, titles, status, phases, enrollment, and dates.",
  },
  examples: [{ input: { query: { "query.term": "ozempic", pageSize: 3 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      "query.term": { type: "string", minLength: 1 },
      "query.cond": { type: "string", minLength: 1 },
      "query.intr": { type: "string", minLength: 1 },
      "query.spons": { type: "string", minLength: 1 },
      pageSize: { type: "integer", minimum: 1, maximum: 100 },
      pageToken: { type: "string", minLength: 1 },
    },
  }),
  output: {
    type: "object",
    properties: {
      studies: { type: "array" },
    },
    required: ["studies"],
  },
  noResult: {
    when: ({ response }) => {
      const studies = at(response.body, "studies");
      return (
        response.status === 200 &&
        Array.isArray(studies) &&
        studies.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v2/studies",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "clinical.trials.search",
    input: (asked) => ({
      query: {
        "query.term": String(asked.query),
        pageSize: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      trials: entries(
        at(response.body, "studies"),
        (study) => {
          const proto = at(study, "protocolSection");
          const ident = at(proto, "identificationModule");
          const status = at(proto, "statusModule");
          const design = at(proto, "designModule");
          const id = textOf(at(ident, "nctId"));
          const phases = textList(at(design, "phases"));
          const conditions = textList(
            at(proto, "conditionsModule", "conditions"),
          );
          return {
            id,
            title:
              textOf(at(ident, "briefTitle")) ??
              textOf(at(ident, "officialTitle")),
            status: textOf(at(status, "overallStatus")),
            study_type: textOf(at(design, "studyType")),
            ...(phases === undefined ? {} : { phases }),
            sponsor: textOf(
              at(proto, "sponsorCollaboratorsModule", "leadSponsor", "name"),
            ),
            ...(conditions === undefined ? {} : { conditions }),
            enrollment: wholeOf(at(design, "enrollmentInfo", "count")),
            start_date: textOf(at(status, "startDateStruct", "date")),
            completion_date: textOf(at(status, "completionDateStruct", "date")),
            ...(id === undefined
              ? {}
              : { url: `https://clinicaltrials.gov/study/${id}` }),
          };
        },
        ["id", "title"],
      ),
    }),
  },
};

export const clinicaltrials: ProviderDefinition = {
  name: "clinicaltrials",
  hosts: [ORIGIN],
  meta: {
    title: "ClinicalTrials.gov",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Official US NIH registry of clinical trials: NCT studies, phases, recruitment status, sponsors, and conditions.",
    homepage: "https://clinicaltrials.gov/",
    documentation: "https://clinicaltrials.gov/data-api/api",
    ask: [
      {
        say: "Search clinical trials involving Ozempic.",
        operation: "search-studies",
        sample: sampleOf(searchStudiesFixture, ["studies"]),
        reply:
          "ClinicalTrials.gov studies matching `ozempic` with NCT IDs, titles, phases, recruitment status, and lead sponsors.",
      },
    ],
  },
  operations: [searchStudies],
};
