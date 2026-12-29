import { Button } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import { ItemGroup } from "@duang-ai/ui/components/item";
import { Search } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useLocale, useM } from "../i18n";
import { useSearchParams } from "../shell/routing";
import { SearchField } from "../shell/search-field";
import { categoryLabel } from "./catalog-labels";
import type { AppSectionId, DataSectionId } from "./sections";

export function Catalog<Id extends AppSectionId | DataSectionId, Item>({
  label,
  search,
  keyOf,
  emptyTitle,
  emptyDescription,
  noMatchTitle,
  children,
}: {
  label: string;
  search(query: string): readonly {
    id: Id;
    title: string;
    titleZh: string;
    items: readonly Item[];
  }[];
  keyOf(item: Item): string;
  emptyTitle: string;
  emptyDescription: string;
  noMatchTitle: string;
  children(item: Item): ReactNode;
}) {
  const t = useM();
  const locale = useLocale((state) => state.locale);
  const titleOf = (section: { title: string; titleZh: string }) =>
    locale === "zh-cn" ? section.titleZh : section.title;
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState("");
  const query = typed.trim();
  const sections = search(query);
  const selected = sections.find(({ id }) => id === params.get("category"));
  function selectCategory(category: Id | null) {
    setParams((previous) => {
      previous.delete("role");
      previous.delete("region");
      if (category === null) previous.delete("category");
      else previous.set("category", category);
      return previous;
    });
  }

  return (
    <>
      <div className="grid gap-3">
        <SearchField
          label={label}
          value={typed}
          onChange={(value) => {
            setTyped(value);
            if (params.has("category")) selectCategory(null);
          }}
          className="h-12 w-full rounded-xl bg-card px-1"
        />
        {sections.length > 1 && (
          <fieldset
            aria-label={t.sources_filter_category_label()}
            className="flex min-w-0 flex-wrap gap-1.5"
          >
            {[
              { id: null, title: t.sources_filter_all() },
              ...sections.map((section) => ({
                id: section.id,
                title: titleOf(section),
              })),
            ].map(({ id, title }) => (
              <Button
                title={title}
                key={id ?? "all"}
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={(selected?.id ?? null) === id}
                className="h-auto min-h-8 rounded-full px-3 text-[13px] text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground aria-pressed:hover:text-background"
                onClick={() => selectCategory(id)}
              >
                {id === null ? title : categoryLabel(id, locale)}
              </Button>
            ))}
          </fieldset>
        )}
      </div>
      {sections.length === 0 ? (
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Search />
            </EmptyMedia>
            <EmptyTitle>{query ? noMatchTitle : emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {!query
                ? emptyDescription
                : t.sources_picker_no_match_desc({ query })}
            </EmptyDescription>
          </EmptyHeader>
          {query !== "" && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={() => setTyped("")}>
                {t.sources_filter_clear()}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="grid gap-8">
          {(selected ? [selected] : sections).map((section) => (
            <section key={section.id} className="grid gap-4">
              <h2 className="flex items-baseline gap-2 text-base font-semibold">
                {titleOf(section)}
              </h2>
              <ItemGroup className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3.5">
                {section.items.map((item) => (
                  // biome-ignore lint/a11y/useSemanticElements: the list is an ItemGroup
                  <div key={keyOf(item)} role="listitem" className="min-w-0">
                    {children(item)}
                  </div>
                ))}
              </ItemGroup>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
