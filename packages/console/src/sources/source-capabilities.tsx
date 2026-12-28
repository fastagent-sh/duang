import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@duang-ai/ui/components/accordion";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { matches, SearchField } from "../shell/search-field";
import { Section } from "../shell/section";
import { fieldsOf, parametersOf } from "./fields";
import { Fields } from "./fields-table";
import {
  type Source,
  type SourceOperation,
  useOperation,
} from "./sources-queries";
import { Words } from "./words";

const OTHER = "Other";
const FEW = 12;

export function groupsOf(
  operations: readonly SourceOperation[],
): { title: string; operations: SourceOperation[] }[] {
  const groups = new Map<string, SourceOperation[]>();
  for (const operation of operations) {
    const title = operation.group ?? OTHER;
    groups.set(title, [...(groups.get(title) ?? []), operation]);
  }
  const other = groups.get(OTHER);
  groups.delete(OTHER);
  return [
    ...[...groups].map(([title, operations]) => ({ title, operations })),
    ...(other === undefined ? [] : [{ title: OTHER, operations: other }]),
  ];
}

function Details({ teamId, id }: { teamId: string; id: string }) {
  const t = useM();
  const { operation, problem, retry } = useOperation(teamId, id);
  if (problem === "not_found")
    return (
      <p className="text-sm text-muted-foreground">
        {t.sources_detail_not_found()}
      </p>
    );
  if (problem !== null)
    return (
      <LoadFailure onRetry={retry}>{t.sources_ops_load_failed()}</LoadFailure>
    );
  if (operation === undefined) return <Loading />;
  const gives = fieldsOf(operation.output_schema);
  return (
    <div className="grid gap-3 text-sm">
      <p className="whitespace-pre-line">
        <Words text={operation.description} />
      </p>
      {operation.notes !== undefined && (
        <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
          {operation.notes.map((note) => (
            <li key={note}>
              <Words text={note} />
            </li>
          ))}
        </ul>
      )}
      <details className="grid gap-3">
        <summary className="w-fit cursor-pointer text-muted-foreground underline-offset-4 hover:underline">
          {t.sources_ops_for_developers()}
        </summary>
        <div className="grid gap-4 pt-1">
          <p className="font-mono text-xs text-muted-foreground">
            {operation.method} {operation.id}
          </p>
          <Fields
            title={t.sources_ops_takes()}
            fields={parametersOf(operation.input_schema)}
          />
          {gives.length > 0 && (
            <Fields title={t.sources_ops_gives()} fields={gives} />
          )}
          {operation.paginated && (
            <p className="text-muted-foreground">{t.sources_ops_paginated()}</p>
          )}
        </div>
      </details>
    </div>
  );
}

function Capability({
  teamId,
  provider,
  operation,
}: {
  teamId: string;
  provider: string;
  operation: SourceOperation;
}) {
  return (
    <AccordionItem value={operation.name}>
      <AccordionTrigger className="font-normal hover:no-underline">
        <Words text={operation.summary} />
      </AccordionTrigger>
      <AccordionContent>
        <Details teamId={teamId} id={`${provider}/${operation.name}`} />
      </AccordionContent>
    </AccordionItem>
  );
}

function Capabilities({
  teamId,
  provider,
  operations,
}: {
  teamId: string;
  provider: string;
  operations: readonly SourceOperation[];
}) {
  return (
    <Accordion multiple>
      {operations.map((operation) => (
        <Capability
          key={operation.name}
          teamId={teamId}
          provider={provider}
          operation={operation}
        />
      ))}
    </Accordion>
  );
}

export function SourceCapabilities({
  teamId,
  source,
  operations,
  searched,
  onSearch,
}: {
  teamId: string;
  source: Source;
  operations: readonly SourceOperation[];
  searched: string;
  onSearch(typed: string): void;
}) {
  const t = useM();
  const app = source.kind === "app";
  if (operations.length === 0) return null;
  const many = operations.length > FEW;
  const searching = searched.trim() !== "";
  const shown = operations.filter((one) =>
    matches(searched, [one.summary, one.id]),
  );
  const groups = groupsOf(shown);
  return (
    <Section
      title={app ? t.sources_ops_app_heading() : t.sources_ops_data_heading()}
    >
      {many && (
        <SearchField
          label={t.sources_ops_search({ title: source.title })}
          value={searched}
          onChange={onSearch}
        />
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t.sources_ops_no_match()}
        </p>
      ) : groups.length > 1 ? (
        <Accordion
          multiple
          key={String(searching)}
          defaultValue={
            many && !searching ? [] : groups.map((group) => group.title)
          }
        >
          {groups.map((group) => (
            <AccordionItem key={group.title} value={group.title}>
              <AccordionTrigger className="items-center hover:no-underline">
                <span>
                  {group.title}{" "}
                  <span className="font-normal text-muted-foreground">
                    {group.operations.length === 1
                      ? t.sources_ops_count_one()
                      : t.sources_ops_count_many({
                          count: String(group.operations.length),
                        })}
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <Capabilities
                  teamId={teamId}
                  provider={source.name}
                  operations={group.operations}
                />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      ) : (
        <Capabilities
          teamId={teamId}
          provider={source.name}
          operations={shown}
        />
      )}
    </Section>
  );
}

export function Authority({
  source,
  limits,
  team,
}: {
  source: Source;
  limits: readonly string[] | undefined;
  team: string;
}) {
  const t = useM();
  return (
    <div className="grid gap-3 text-sm">
      <p>{t.sources_authority_line({ teamName: team, title: source.title })}</p>
      {limits !== undefined && limits.length > 0 && (
        <div className="grid gap-1">
          <h3 className="font-medium">{t.sources_authority_limits()}</h3>
          <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
            {limits.map((limit) => (
              <li key={limit}>
                <Words text={limit} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
