import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { MoreHorizontal } from "lucide-react";
import { useM } from "../i18n";
import { formatDay } from "../lib/dates";
import type { Connection } from "./connections-queries";

/** The accounts the team has: whose they are, whether they work, and what can be done with them. */
export function ConnectionsTable({
  connections,
  titleOf,
  logoOf,
  onRename,
  onMakeDefault,
  onReconnect,
  onDelete,
  addedBy,
}: {
  connections: readonly Connection[];
  titleOf(provider: string): string;
  /** The mark of a provider, when it has one. */
  logoOf(provider: string): string | undefined;
  onRename(connection: Connection): void;
  onMakeDefault(connection: Connection): void;
  /** Absent for an account the team can no longer connect to the provider of. */
  onReconnect(connection: Connection): (() => void) | undefined;
  onDelete(connection: Connection): void;
  /** Who added it, when that is known. */
  addedBy?(connection: Connection): string | undefined;
}) {
  const t = useM();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.conn_table_account()}</TableHead>
          <TableHead>{t.common_status()}</TableHead>
          <TableHead>{t.common_added()}</TableHead>
          <TableHead className="w-10">
            <span className="sr-only">{t.common_actions()}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {connections.map((connection) => {
          const reconnect = onReconnect(connection);
          const broken = connection.state.kind === "needs_authorization";
          const adder = addedBy?.(connection);
          return (
            <TableRow key={connection.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <EntityMark
                    name={titleOf(connection.provider)}
                    image={logoOf(connection.provider)}
                  />
                  <div className="grid min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">
                        {connection.name}
                      </span>
                      {connection.is_default && (
                        <Badge variant="outline">{t.common_default()}</Badge>
                      )}
                    </div>
                    <span className="truncate text-xs text-muted-foreground">
                      {[
                        titleOf(connection.provider),
                        connection.kind === "api_key"
                          ? t.common_api_key()
                          : "OAuth",
                        connection.account?.label,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                {broken ? (
                  <StatusBadge tone="danger">
                    {t.conn_status_needs_auth()}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="success">{t.common_active()}</StatusBadge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {adder !== undefined
                  ? t.common_added_by({
                      date: formatDay(connection.created_at),
                      name: adder,
                    })
                  : formatDay(connection.created_at)}
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={t.common_actions_for({
                          name: connection.name,
                        })}
                      />
                    }
                  >
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {broken && reconnect && (
                      <DropdownMenuItem onClick={reconnect}>
                        {t.common_reconnect()}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => onRename(connection)}>
                      {t.common_rename()}
                    </DropdownMenuItem>
                    {!connection.is_default && (
                      <DropdownMenuItem
                        onClick={() => onMakeDefault(connection)}
                      >
                        {t.conn_make_default()}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onDelete(connection)}
                    >
                      {t.common_delete()}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
