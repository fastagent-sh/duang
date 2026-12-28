import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@duang-ai/ui/components/item";
import { providerCopy } from "../catalog-zh";
import { useLocale } from "../i18n";
import { Link } from "../shell/routing";
import { StateMark, sourcePath } from "./source-item";
import type { Source } from "./sources-queries";

export type ServingSource = {
  provider: string;
  /** What the team's sources say of it, when it is one of them. */
  source: Source | undefined;
  /** How this source takes part, in a few words. */
  detail?: string | undefined;
  state: Source["state"];
};

/** The sources that serve something, each with whether it can be used now; a card leads to the source. */
export function SourceCards({
  teamId,
  items,
}: {
  teamId: string;
  items: readonly ServingSource[];
}) {
  const locale = useLocale((state) => state.locale);
  return (
    <ItemGroup className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map(({ provider, source, detail, state }) => {
        const title = providerCopy(
          provider,
          { title: source?.title ?? provider, summary: "" },
          locale,
        ).title;
        return (
          // biome-ignore lint/a11y/useSemanticElements: the list is an ItemGroup
          <div key={provider} role="listitem">
            <Item
              variant="outline"
              className="h-full flex-nowrap gap-3 p-4"
              render={<Link to={sourcePath(teamId, provider)} />}
            >
              <EntityMark name={title} image={source?.logo} />
              <ItemContent>
                <ItemTitle>{title}</ItemTitle>
                {detail !== undefined && (
                  <ItemDescription>{detail}</ItemDescription>
                )}
              </ItemContent>
              <ItemActions>
                <StateMark state={state} kind={source?.kind} />
              </ItemActions>
            </Item>
          </div>
        );
      })}
    </ItemGroup>
  );
}
