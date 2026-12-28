import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { type FormEvent, useState } from "react";
import { parse as parseYaml } from "yaml";
import { useM } from "../i18n";
import { importProblem } from "./provider-problems";
import {
  type CustomProvider,
  type OpenApiImport,
  useImportOperations,
} from "./providers-queries";

/** The document a file holds, read as JSON or as YAML, or why it is neither. */
export async function readDocument(
  file: File,
): Promise<
  | { readonly kind: "read"; readonly document: Record<string, unknown> }
  | { readonly kind: "unreadable" }
> {
  const text = await file.text();
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    try {
      // YAML is a superset of JSON, so this is what a file that is not JSON is read as.
      document = parseYaml(text, { maxAliasCount: 1000 });
    } catch {
      return { kind: "unreadable" };
    }
  }
  return document !== null &&
    typeof document === "object" &&
    !Array.isArray(document)
    ? { kind: "read", document: document as Record<string, unknown> }
    : { kind: "unreadable" };
}

/** The names a person wrote, separated by commas or spaces. */
function namesIn(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}

/**
 * Gives a team's own provider the operations an OpenAPI document describes, so agents can find
 * them and call them by name. The document is read here and sent as JSON; the server decides
 * which of its operations can be sent as described, and says why it left out the others.
 */
export function ImportOperationsDialog({
  teamId,
  target,
  onClose,
}: {
  teamId: string;
  target: CustomProvider;
  onClose(): void;
}) {
  const t = useM();
  const { importDocument, pending, problem } = useImportOperations(
    teamId,
    target.name,
  );
  const [file, setFile] = useState<File | null>(null);
  const [reads, setReads] = useState("");
  const [unreadable, setUnreadable] = useState(false);
  const [imported, setImported] = useState<OpenApiImport | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (file === null) return;
    const read = await readDocument(file);
    setUnreadable(read.kind === "unreadable");
    if (read.kind === "unreadable") return;
    const names = namesIn(reads);
    importDocument(
      {
        openapi: read.document,
        ...(names.length === 0 ? {} : { read: names }),
      },
      setImported,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {imported === null ? (
          <form className="grid gap-4" onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>
                {t.providers_import_title({ name: target.name })}
              </DialogTitle>
              <DialogDescription>
                {t.providers_import_desc({
                  name: target.name,
                  baseUrl: target.base_url,
                })}
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="import-document">
                  {t.providers_import_doc_label()}
                </FieldLabel>
                <Input
                  id="import-document"
                  type="file"
                  accept=".json,.yaml,.yml,application/json,application/yaml"
                  onChange={(event) => {
                    setFile(event.target.files?.[0] ?? null);
                    setUnreadable(false);
                  }}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="import-reads">
                  {t.providers_import_reads_label()}
                </FieldLabel>
                <Input
                  id="import-reads"
                  autoComplete="off"
                  placeholder="search-orders"
                  value={reads}
                  onChange={(event) => setReads(event.target.value)}
                />
                <FieldDescription>
                  {t.providers_import_reads_hint()}
                </FieldDescription>
              </Field>
            </FieldGroup>
            {(unreadable || problem !== null) && (
              <Alert variant="destructive">
                <AlertDescription>
                  {unreadable
                    ? t.providers_import_unreadable()
                    : problem !== null && importProblem(problem)}
                </AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {t.common_cancel()}
              </Button>
              <Button type="submit" pending={pending} disabled={file === null}>
                {t.providers_import_submit()}
              </Button>
            </div>
          </form>
        ) : (
          <div className="grid gap-4">
            <DialogHeader>
              <DialogTitle>
                {imported.provider.operations.length === 1
                  ? t.providers_import_done_one()
                  : t.providers_import_done_many({
                      count: String(imported.provider.operations.length),
                    })}
              </DialogTitle>
              <DialogDescription>
                {t.providers_import_done_desc({ name: target.name })}
              </DialogDescription>
            </DialogHeader>
            {imported.provider.operations.length > 0 && (
              <div className="max-h-72 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t.providers_import_col_op()}</TableHead>
                      <TableHead>{t.providers_import_col_req()}</TableHead>
                      <TableHead>{t.providers_import_col_effect()}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {imported.provider.operations.map((operation) => (
                      <TableRow key={operation.name}>
                        <TableCell>
                          <div className="grid min-w-0">
                            <span className="truncate font-medium">
                              {operation.name}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {operation.summary}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {operation.method} {operation.path}
                        </TableCell>
                        <TableCell>
                          {operation.effect === "read"
                            ? t.providers_import_effect_read()
                            : t.providers_import_effect_write()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {imported.skipped.length > 0 && (
              <div className="grid gap-2">
                <h3 className="font-medium">
                  {t.providers_import_skipped({
                    count: String(imported.skipped.length),
                  })}
                </h3>
                <ul className="grid max-h-48 gap-1 overflow-y-auto text-xs">
                  {imported.skipped.map((one) => (
                    // A path left out whole is not read for its methods, so each is said once.
                    <li key={`${one.method} ${one.path}`}>
                      <span className="font-mono">
                        {one.method} {one.path}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        — {one.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={onClose}>{t.common_done()}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
