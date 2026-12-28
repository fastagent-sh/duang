import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import { providerCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import { CatalogCard } from "./catalog-card";
import { searchSources } from "./catalog-search";
import { Catalog } from "./section-list";
import type { SourceConnectionAction } from "./source-connection";
import { SourceState, sourcePath } from "./source-item";
import type { Source } from "./sources-queries";

/** One directory interaction for apps and data: browse the card or connect from its button. */
export function SourcePicker({
  teamId,
  kind,
  sources,
  accountsOf,
  actionFor,
  onConnect,
}: {
  teamId: string;
  kind: Source["kind"];
  sources: readonly Source[];
  accountsOf(source: Source): number;
  actionFor(source: Source): SourceConnectionAction | undefined;
  onConnect(action: SourceConnectionAction): void;
}) {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const { formatSourcePrice } = useConsoleOptions();
  const app = kind === "app";
  return (
    <Catalog
      label={app ? t.sources_search_apps() : t.sources_search_data()}
      search={(query) => searchSources(kind, sources, query)}
      keyOf={(source) => source.name}
      emptyTitle={
        app
          ? t.sources_picker_none_apps_title()
          : t.sources_picker_none_data_title()
      }
      emptyDescription={
        app
          ? t.sources_picker_none_apps_desc()
          : t.sources_picker_none_data_desc()
      }
      noMatchTitle={
        app
          ? t.sources_picker_no_match_apps_title()
          : t.sources_picker_no_match_data_title()
      }
    >
      {(source) => {
        const accounts = accountsOf(source);
        const action = actionFor(source);
        const localized = providerCopy(
          source.name,
          { title: source.title, summary: source.summary ?? "" },
          locale,
        );
        const price = !app ? (formatSourcePrice?.(source.name) ?? null) : null;
        return (
          <CatalogCard
            to={sourcePath(teamId, source.name)}
            title={localized.title}
            mark={
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-card"
              >
                <EntityMark
                  name={localized.title}
                  image={source.logo}
                  size="sm"
                />
              </span>
            }
            subtitle={
              accounts > 0 && source.state === "connected" ? (
                <StatusBadge tone="success">
                  {t.sources_picker_connected_count({
                    count: String(accounts),
                  })}
                </StatusBadge>
              ) : source.state !== "not_connected" || !action ? (
                <SourceState source={source} />
              ) : null
            }
            summary={localized.summary}
            actions={
              <>
                {price !== null && (
                  <Badge
                    variant="secondary"
                    className="font-mono text-[11px] font-medium tabular-nums"
                  >
                    {price}
                  </Badge>
                )}
                {action && (
                  <Button
                    className="relative z-10"
                    size="sm"
                    variant="outline"
                    aria-label={t.sources_action_for({
                      action: action.label,
                      title: localized.title,
                    })}
                    onClick={() => onConnect(action)}
                  >
                    {action.label}
                  </Button>
                )}
              </>
            }
          />
        );
      }}
    </Catalog>
  );
}
