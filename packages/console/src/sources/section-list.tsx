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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import {
  Banknote,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  CodeXml,
  CreditCard,
  FolderKanban,
  Globe,
  LayoutGrid,
  Library,
  type LucideIcon,
  Megaphone,
  MessagesSquare,
  Scale,
  Search,
  ShoppingBag,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useLocale, useM } from "../i18n";
import { useSearchParams } from "../shell/routing";
import { SearchField } from "../shell/search-field";
import { categoryLabel } from "./catalog-labels";
import type { AppSectionId, DataSectionId } from "./sections";

type Category = AppSectionId | DataSectionId;
const icons: Record<Category, LucideIcon> = {
  "web-search": Globe,
  "seo-ads": TrendingUp,
  "people-companies-jobs": Users,
  social: MessagesSquare,
  ecommerce: ShoppingBag,
  "apps-reviews": Star,
  "public-records": Scale,
  "finance-crypto": Banknote,
  "research-media": Library,
  workspace: BriefcaseBusiness,
  projects: FolderKanban,
  engineering: CodeXml,
  "crm-support": Users,
  "analytics-seo": ChartNoAxesCombined,
  "marketing-cms": Megaphone,
  "commerce-billing": CreditCard,
  "social-ads": MessagesSquare,
};

export function Catalog<Item>({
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
    id: Category;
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
  const all = sections.flatMap((section) => section.items);
  const items = selected?.items ?? all;
  const categories = [
    {
      value: "all" as const,
      label: t.sources_filter_all(),
      title: t.sources_filter_all(),
      count: all.length,
      Icon: LayoutGrid,
    },
    ...sections.map((section) => ({
      value: section.id,
      label: categoryLabel(section.id, locale),
      title: titleOf(section),
      count: section.items.length,
      Icon: icons[section.id],
    })),
  ];
  const active = selected?.id ?? "all";
  function selectCategory(category: Category | "all") {
    setParams((previous) => {
      previous.delete("role");
      previous.delete("region");
      if (category === "all") previous.delete("category");
      else previous.set("category", category);
      return previous;
    });
  }

  return (
    <>
      <SearchField
        label={label}
        value={typed}
        onChange={(value) => {
          setTyped(value);
          if (params.has("category")) selectCategory("all");
        }}
        className="h-12 w-full rounded-xl bg-card px-1"
      />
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
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-4 @min-[52rem]:grid-cols-[12.5rem_minmax(0,1fr)] @min-[52rem]:gap-8">
            <fieldset
              aria-label={t.sources_filter_category_label()}
              className="sticky top-5 hidden max-h-[calc(100dvh-2.5rem)] min-w-0 gap-1 overflow-y-auto @min-[52rem]:grid"
            >
              {categories.map(({ value, label, title, count, Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant="ghost"
                  title={title}
                  aria-pressed={active === value}
                  onClick={() => selectCategory(value)}
                  className="w-full justify-start gap-2.5 rounded-lg px-3 font-normal text-muted-foreground aria-pressed:bg-muted aria-pressed:font-semibold aria-pressed:text-foreground"
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                  <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
                    {count}
                  </span>
                </Button>
              ))}
            </fieldset>
            <div className="@min-[52rem]:hidden">
              <Select<Category | "all">
                items={categories}
                value={active}
                onValueChange={(value) => {
                  if (value !== null) selectCategory(value);
                }}
              >
                <SelectTrigger
                  aria-label={t.sources_filter_category_label()}
                  className="w-full bg-card"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(({ value, label, count, Icon }) => (
                    <SelectItem key={value} value={value}>
                      <Icon aria-hidden="true" />
                      {label}
                      <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                        {count}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ItemGroup className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3.5">
              {items.map((item) => (
                // biome-ignore lint/a11y/useSemanticElements: the list is an ItemGroup
                <div key={keyOf(item)} role="listitem" className="min-w-0">
                  {children(item)}
                </div>
              ))}
            </ItemGroup>
          </div>
        </div>
      )}
    </>
  );
}
