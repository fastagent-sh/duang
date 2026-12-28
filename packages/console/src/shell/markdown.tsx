import { Fragment } from "react";

/** A run of text and how it is set: `**bold**` and `` `code` `` are all of it a reply has. */
interface Run {
  readonly text: string;
  readonly bold?: boolean;
  readonly code?: boolean;
  /** Where its text starts among all the text of the reply. */
  readonly from?: number;
}

type Block =
  | { readonly kind: "heading"; readonly runs: readonly Run[] }
  | { readonly kind: "paragraph"; readonly runs: readonly Run[] }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly items: readonly (readonly Run[])[];
    }
  | {
      readonly kind: "table";
      readonly head: readonly (readonly Run[])[];
      readonly rows: readonly (readonly (readonly Run[])[])[];
    };

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`)/;

function runsOf(text: string): Run[] {
  return text
    .split(INLINE)
    .filter((part) => part !== "")
    .map((part) =>
      part.startsWith("**")
        ? { text: part.slice(2, -2), bold: true }
        : part.startsWith("`")
          ? { text: part.slice(1, -1), code: true }
          : { text: part },
    );
}

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

const isRule = (line: string) => /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line);

/**
 * What the definitions write a reply in: paragraphs, `##` headings, `-` and `1.` lists and `|`
 * tables, with bold and code in a line. It is the markdown an agent answers in, and no more of it
 * than a reply here uses.
 */
function parse(source: string): Block[] {
  const lines = source.split("\n");
  const blocks: Block[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] ?? "";
    if (line.trim() === "") {
      at += 1;
    } else if (line.startsWith("#")) {
      blocks.push({
        kind: "heading",
        runs: runsOf(line.replace(/^#+\s*/, "")),
      });
      at += 1;
    } else if (line.startsWith("|")) {
      const rows: string[] = [];
      while ((lines[at] ?? "").startsWith("|")) {
        rows.push(lines[at] ?? "");
        at += 1;
      }
      const [head = "", ...rest] = rows;
      blocks.push({
        kind: "table",
        head: cellsOf(head).map(runsOf),
        rows: rest
          .filter((row) => !isRule(row))
          .map((row) => cellsOf(row).map(runsOf)),
      });
    } else if (/^(-|\d+\.)\s/.test(line)) {
      const ordered = /^\d+\./.test(line);
      const items: Run[][] = [];
      while (/^(-|\d+\.)\s/.test(lines[at] ?? "")) {
        items.push(runsOf((lines[at] ?? "").replace(/^(-|\d+\.)\s+/, "")));
        at += 1;
      }
      blocks.push({ kind: "list", ordered, items });
    } else {
      const text: string[] = [];
      while (
        at < lines.length &&
        (lines[at] ?? "").trim() !== "" &&
        !/^(#|\||-\s|\d+\.\s)/.test(lines[at] ?? "")
      ) {
        text.push(lines[at] ?? "");
        at += 1;
      }
      blocks.push({ kind: "paragraph", runs: runsOf(text.join(" ")) });
    }
  }
  return blocks;
}

/** The runs of a reply in the order they are read, so that each can say where it starts. */
function place(blocks: readonly Block[]): { blocks: Block[]; length: number } {
  let cursor = 0;
  const put = (runs: readonly Run[]): Run[] =>
    runs.map((run) => {
      const placed = { ...run, from: cursor };
      cursor += run.text.length;
      return placed;
    });
  const placed = blocks.map((block): Block => {
    switch (block.kind) {
      case "heading":
      case "paragraph":
        return { ...block, runs: put(block.runs) };
      case "list":
        return { ...block, items: block.items.map(put) };
      default:
        return {
          ...block,
          head: block.head.map(put),
          rows: block.rows.map((row) => row.map(put)),
        };
    }
  });
  return { blocks: placed, length: cursor };
}

/** How many characters of text a reply has, which is what streams. */
export function lengthOf(source: string): number {
  return place(parse(source)).length;
}

/** Whether any of the text of these runs has come: what is around it (a line, a bullet) waits for it. */
const started = (runs: readonly Run[] | undefined, shown: number): boolean =>
  shown > (runs?.[0]?.from ?? 0);

function Runs({ runs, shown }: { runs: readonly Run[]; shown: number }) {
  return runs.map((run, index) => {
    const seen = Math.min(
      run.text.length,
      Math.max(0, shown - (run.from ?? 0)),
    );
    const inner = (
      <>
        {run.text.slice(0, seen)}
        <span className="opacity-0">{run.text.slice(seen)}</span>
      </>
    );
    return run.code ? (
      <code
        // Runs of a line are in a fixed order and never change.
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
        key={index}
        className={`rounded bg-muted px-1 font-mono text-[0.85em] ${seen === 0 ? "opacity-0" : ""}`}
      >
        {inner}
      </code>
    ) : run.bold ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
      <strong key={index} className="font-semibold">
        {inner}
      </strong>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
      <Fragment key={index}>{inner}</Fragment>
    );
  });
}

/**
 * A reply as an agent shows it, up to `shown` characters of its text. All of it is laid out from
 * the start and what has not come is hidden, so that streaming does not move what is below it.
 */
export function Markdown({
  source,
  shown,
}: {
  source: string;
  /** How many characters of the text are to be seen; all of it when it is not given. */
  shown?: number;
}) {
  const seen = shown ?? Number.POSITIVE_INFINITY;
  return (
    <div className="grid gap-4 leading-relaxed">
      {place(parse(source)).blocks.map((block, index) => {
        // Blocks of a reply are in a fixed order and never change.
        const key = index;
        // A block that has not begun is not there yet, so that the reply grows as it is said.
        const first =
          block.kind === "list"
            ? block.items[0]
            : block.kind === "table"
              ? block.head[0]
              : block.runs;
        if (!started(first, seen)) return null;
        switch (block.kind) {
          case "heading":
            return (
              <h3 key={key} className="font-semibold">
                <Runs runs={block.runs} shown={seen} />
              </h3>
            );
          case "paragraph":
            return (
              <p key={key}>
                <Runs runs={block.runs} shown={seen} />
              </p>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List
                key={key}
                className={`grid gap-1.5 pl-5 ${block.ordered ? "list-decimal" : "list-disc"}`}
              >
                {block.items.map((item, at) =>
                  started(item, seen) ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
                    <li key={at}>
                      <Runs runs={item} shown={seen} />
                    </li>
                  ) : null,
                )}
              </List>
            );
          }
          default:
            return (
              <div key={key} className="overflow-x-auto">
                {/* Lines are on the cells and the borders are not merged, so that a row, with its line,
                    can be hidden until its text comes. */}
                <table className="w-full border-separate border-spacing-0 text-left text-sm">
                  <thead>
                    <tr>
                      {block.head.map((cell, at) => (
                        <th
                          // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
                          key={at}
                          className={`border-b py-2 pr-4 font-medium text-muted-foreground ${started(block.head[0], seen) ? "" : "opacity-0"}`}
                        >
                          <Runs runs={cell} shown={seen} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, at) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
                      <tr key={at}>
                        {row.map((cell, inRow) => (
                          <td
                            // biome-ignore lint/suspicious/noArrayIndexKey: fixed order
                            key={inRow}
                            className={`py-2 pr-4 align-top ${at === block.rows.length - 1 ? "" : "border-b"} ${started(row[0], seen) ? "" : "opacity-0"}`}
                          >
                            <Runs runs={cell} shown={seen} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
