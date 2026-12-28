import { providerCopy } from "../catalog-zh";
import { LABELS, LABELS_ZH } from "../connections/topics";
import { matches } from "../shell/search-field";
import {
  appSectionsOfProviders,
  appSectionTitle,
  dataSectionsOfProviders,
  dataSectionTitle,
} from "./sections";
import type { Source } from "./sources-queries";

export function searchSections<Id extends string, Item>(
  sections: readonly { id: Id; title: string; items: Item[] }[],
  query: string,
  chineseTitle: (id: Id) => string,
  match: (item: Item, category: Id, query: string) => Item | undefined,
) {
  const typed = query.trim();
  return sections.flatMap((section) => {
    const titleZh = chineseTitle(section.id);
    if (matches(typed, [section.title, titleZh]))
      return [{ ...section, titleZh }];
    const items = section.items.flatMap((item) => {
      const result = match(item, section.id, typed);
      return result === undefined ? [] : [result];
    });
    return items.length ? [{ ...section, titleZh, items }] : [];
  });
}

function matchingSource(source: Source, _category: string, query: string) {
  const zh = providerCopy(
    source.name,
    { title: source.title, summary: source.summary ?? "" },
    "zh-cn",
  );
  return matches(query, [
    source.name,
    source.title,
    source.summary ?? "",
    zh.title,
    zh.summary,
    ...(source.topics ?? []).flatMap((one) => [LABELS[one], LABELS_ZH[one]]),
  ])
    ? source
    : undefined;
}

export function searchSources(
  kind: Source["kind"],
  sources: readonly Source[],
  query: string,
) {
  const catalog = sources.filter((source) => source.kind === kind);
  const topic = (source: Source) => source.topics?.[0];
  return kind === "app"
    ? searchSections(
        appSectionsOfProviders(catalog, (source) => source.name, topic),
        query,
        (id) => appSectionTitle(id, "zh-cn"),
        matchingSource,
      )
    : searchSections(
        dataSectionsOfProviders(catalog, topic),
        query,
        (id) => dataSectionTitle(id, "zh-cn"),
        matchingSource,
      );
}
