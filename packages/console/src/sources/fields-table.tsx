import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { useM } from "../i18n";
import type { Field } from "./fields";
import { Words } from "./words";

/** What something takes or gives, field by field. */
export function Fields({
  title,
  fields,
}: {
  title: string;
  fields: readonly Field[];
}) {
  const t = useM();
  // A provider describes what it takes more often than what it gives, so a column that nothing
  // fills is not drawn.
  const described = fields.some((field) => field.description !== undefined);
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t.sources_fields_none()}
        </p>
      ) : (
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-1/4">
                {t.sources_fields_col_name()}
              </TableHead>
              <TableHead className="w-1/4">
                {t.sources_fields_col_kind()}
              </TableHead>
              {described && (
                <TableHead>{t.sources_fields_col_desc()}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {fields.map((field) => (
              <TableRow key={field.name}>
                <TableCell className="align-top font-mono text-xs">
                  {field.name}
                  {field.required && (
                    <span className="block font-sans text-muted-foreground">
                      {t.sources_fields_required()}
                    </span>
                  )}
                </TableCell>
                <TableCell className="align-top whitespace-normal break-words text-muted-foreground">
                  {field.type}
                </TableCell>
                {described && (
                  <TableCell className="align-top whitespace-normal">
                    {field.description !== undefined && (
                      <Words text={field.description} />
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
