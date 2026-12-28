import { capabilityCopy } from "../catalog-zh";
import { LABELS, LABELS_ZH } from "../connections/topics";
import { matches } from "../shell/search-field";
import { searchSections } from "./catalog-search";
import {
  type DataSectionId,
  dataRegionOfSubject,
  dataSectionsOfSubjects,
  dataSectionTitle,
  REGION_FILTERABLE_DATA_SECTIONS,
} from "./sections";
import type { CapabilitySummary } from "./sources-queries";
import { groupSubjects, SUBJECTS_ZH, type SubjectGroup } from "./subjects";

/** Classify complete subjects first. Search changes the preview order, never the
 * subject's category, capability count, or connection status. */
export function searchCatalog(
  capabilities: readonly CapabilitySummary[],
  query: string,
) {
  const sections = dataSectionsOfSubjects(
    groupSubjects(capabilities),
    (group) => group.subject,
    (group) => group.topic,
  );
  return searchSections(
    sections,
    query,
    (id) => dataSectionTitle(id, "zh-cn"),
    matchingSubject,
  );
}

function matchingSubject(
  group: SubjectGroup,
  category: DataSectionId,
  query: string,
): SubjectGroup | undefined {
  const terms = [
    group.title,
    SUBJECTS_ZH[group.subject],
    LABELS[group.topic],
    LABELS_ZH[group.topic],
  ];
  if (REGION_FILTERABLE_DATA_SECTIONS.has(category)) {
    const region = dataRegionOfSubject(group.subject);
    terms.push(region, region === "china" ? "中国" : "全球");
  }
  if (matches(query, terms)) return group;

  const hits: CapabilitySummary[] = [];
  const rest: CapabilitySummary[] = [];
  for (const one of group.capabilities) {
    const zh = capabilityCopy(one.name, one, "zh-cn");
    const found = matches(query, [
      one.name,
      one.title,
      one.summary,
      zh.title,
      zh.summary,
    ]);
    if (found) hits.push(one);
    else rest.push(one);
  }
  return hits.length
    ? { ...group, capabilities: [...hits, ...rest] }
    : undefined;
}
