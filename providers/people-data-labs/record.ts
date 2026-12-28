// Records real People Data Labs responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/people-data-labs/record.ts
//   PEOPLE_DATA_LABS_API_KEY=... bun providers/people-data-labs/record.ts
//
// Without a key only the answer to a key that People Data Labs never issued is recorded, which
// needs no account and costs nothing. With one the successes and the misses are recorded too, and
// each match costs a credit of the account. A call says what it spent in the headers
// `x-call-credits-spent` and `x-call-credits-type`, which are recorded with the content type;
// `x-lifetime-used` and the `x-totallimit-*` headers say what the account has left, which moves with
// every call, and are not recorded. `skill-enrich` is not recorded: our key is answered with
// HTTP 404 "URL not found" for it, as if the account had no such endpoint. A call that finds nothing is HTTP 404 and spends nothing. Each
// new fixture needs its line in `EXPECTED` of provider-fixtures.test.ts.
import { type Invalid, recordInvalid, subject } from "../record";

const real = process.env.PEOPLE_DATA_LABS_API_KEY;
const PERSON = subject("linkedin");
const PROFILE = `linkedin.com/in/${PERSON.value}`;
const ORIGIN = "https://api.peopledatalabs.com";
const KEY: NonNullable<Invalid["key"]> = {
  header: "X-Api-Key",
  ...(real === undefined ? {} : { value: real }),
};
const SPENT = ["x-call-credits-spent", "x-call-credits-type"] as const;

const get = (
  name: string,
  path: string,
  query: Record<string, string | number>,
  rest: Partial<Invalid> = {},
): Invalid => ({
  name,
  operation: name,
  address: `GET api.peopledatalabs.com${path}`,
  input: { query },
  method: "GET",
  url: `${ORIGIN}${path}?${new URLSearchParams(
    Object.entries(query).map(([name, value]) => [name, String(value)]),
  )}`,
  key: KEY,
  succeeds: true,
  keep: SPENT,
  ...rest,
});

const MISS = { succeeds: false } as const;
const SEARCH =
  "SELECT * FROM person WHERE location_country='united states' AND job_title_role='engineering'";

await recordInvalid(
  "people-data-labs",
  new URL("./fixtures/", import.meta.url),
  [
    get(
      "person-enrich-invalid-key",
      "/v5/person/enrich",
      { profile: PROFILE },
      { key: { header: "X-Api-Key" }, succeeds: false },
    ),
    ...(real === undefined
      ? []
      : [
          get("company-enrich", "/v5/company/enrich", {
            website: "stripe.com",
          }),
          get(
            "company-enrich-no-match",
            "/v5/company/enrich",
            { website: "no-such-company-0000.invalid" },
            MISS,
          ),
          ...(PERSON.real
            ? [
                get(
                  "person-enrich-no-match",
                  "/v5/person/enrich",
                  { profile: PROFILE },
                  MISS,
                ),
              ]
            : []),
          get("person-search", "/v5/person/search", { sql: SEARCH, size: 2 }),
          get("company-search", "/v5/company/search", {
            sql: "SELECT * FROM company WHERE location.country='united states' AND industry='computer software'",
            size: 2,
          }),
          get("autocomplete", "/v5/autocomplete", {
            field: "title",
            text: "engineer",
            size: 3,
          }),
          get("company-clean", "/v5/company/clean", { name: "google" }),
          get("location-clean", "/v5/location/clean", {
            location: "sf, ca",
          }),
          get("job-title-enrich", "/v5/job_title/enrich", {
            job_title: "software engineer",
          }),
          get(
            "ip-enrich-hosting-provider",
            "/v5/ip/enrich",
            { ip: "8.8.8.8" },
            MISS,
          ),
        ]),
  ],
);
