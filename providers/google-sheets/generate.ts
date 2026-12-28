// Writes the operations of providers/google-sheets from the discovery document that Google
// publishes for the Google Sheets API (version 4), which generate-app.ts reads as an OpenAPI
// document.
//
//   bun providers/google-sheets/generate.ts && bunx biome check --write providers/google-sheets
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

const SHEETS = "https://sheets.googleapis.com/$discovery/rest?version=v4";

/** What Google's descriptions leave unsaid of a change, by the name the document gives. */
const SAID: Readonly<Record<string, string>> = {
  "spreadsheets.create":
    "Creates a new spreadsheet, in the connected account's Google Drive, and gives its `spreadsheetId` and `spreadsheetUrl`. Properties and sheets may be given in the body.",
  "spreadsheets.values.update":
    "Sets the values of one range of a sheet, written over whatever is in its cells. `valueInputOption` is required: `USER_ENTERED` reads a value as if typed in (a formula or a date is understood), `RAW` stores it as given. The previous values are not kept by this call.",
  "spreadsheets.values.append":
    "Appends rows after the last row of the table that the range is in, in the order given. `valueInputOption` is required: `USER_ENTERED` reads a value as if typed in, `RAW` stores it as given. `insertDataOption` `INSERT_ROWS` adds new rows instead of writing over the empty ones below.",
  "spreadsheets.values.clear":
    "Clears the values of one range, leaving its formatting. It cannot be undone through the API.",
  "spreadsheets.values.batchClear":
    "Clears the values of several ranges, leaving their formatting. It cannot be undone through the API.",
  "spreadsheets.values.batchUpdate":
    "Sets the values of one or more ranges in one call, written over whatever is in their cells. The body's `valueInputOption` is required: `USER_ENTERED` reads a value as if typed in, `RAW` stores it as given.",
  "spreadsheets.batchUpdate":
    "Applies one or more updates to a spreadsheet at once: adding, deleting or moving sheets, formatting, merging cells, sorting, charts, named ranges and the like, each a request in `requests`. They are applied together or not at all. A deleted sheet cannot be restored through the API.",
};

await generateApp({
  provider: "google-sheets",
  examples: {
    "spreadsheets.get": { spreadsheetId: "SPREADSHEET_ID" },
    "spreadsheets.values.get": {
      spreadsheetId: "SPREADSHEET_ID",
      range: "Sheet1!A1:D10",
    },
    "spreadsheets.values.batch-get": {
      spreadsheetId: "SPREADSHEET_ID",
      ranges: ["Sheet1!A1:D10", "Sheet2!A:A"],
    },
    "spreadsheets.values.append": {
      spreadsheetId: "SPREADSHEET_ID",
      range: "Sheet1!A1",
      valueInputOption: "USER_ENTERED",
      body: { values: [["2026-10-28", "Signups", 42]] },
    },
    "spreadsheets.values.update": {
      spreadsheetId: "SPREADSHEET_ID",
      range: "Sheet1!A1:B1",
      valueInputOption: "USER_ENTERED",
      body: { values: [["Name", "Total"]] },
    },
  },
  // These only read, though they are POSTs.
  read: [
    "spreadsheets.get-by-data-filter",
    "spreadsheets.developer-metadata.search",
    "spreadsheets.values.batch-get-by-data-filter",
  ],
  prepare: (operation) => {
    const said = SAID[String(operation.operationId ?? "")];
    if (said === undefined) return;
    operation.description = said;
    // Google leaves these without a default, and refuses a call that has none.
    for (const parameter of (operation.parameters ?? []) as {
      name?: string;
      required?: boolean;
    }[])
      if (parameter.name === "valueInputOption") parameter.required = true;
    operation.summary = said.split(/(?<=\.)\s/)[0] ?? said;
  },
  source: "Google Sheets API v4 discovery document",
  document: await fetchSpec(SHEETS),
  shareDefs: true,
  group: ({ name }) =>
    name.startsWith("spreadsheets.values.")
      ? "values"
      : name.startsWith("spreadsheets.developer-metadata.")
        ? "developer metadata"
        : name.startsWith("spreadsheets.sheets.")
          ? "sheets"
          : "spreadsheets",
});
