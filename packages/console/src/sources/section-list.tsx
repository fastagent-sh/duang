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

export function Catalog<Id extends string, Item>({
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
          className="w-full bg-card"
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
                key={id ?? "all"}
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={(selected?.id ?? null) === id}
                className="h-auto min-h-8 max-w-full rounded-full border-border/60 bg-card whitespace-normal aria-pressed:border-transparent aria-pressed:bg-brand-subtle aria-pressed:text-brand-text aria-pressed:hover:bg-brand-subtle aria-pressed:hover:text-brand-text"
                onClick={() => selectCategory(id)}
              >
                {title}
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
              <h2 className="flex items-baseline gap-2 text-base font-medium">
                {titleOf(section)}
                <span className="text-sm font-normal text-muted-foreground">
                  {section.items.length}
                </span>
              </h2>
              <ItemGroup className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {section.items.map((item) => (
                  // biome-ignore lint/a11y/useSemanticElements: the list is an ItemGroup
                  <div key={keyOf(item)} role="listitem">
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
