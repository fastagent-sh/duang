import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@duang-ai/ui/components/breadcrumb";
import { Fragment } from "react";
import { capabilityCopy, providerCopy } from "../catalog-zh";
import { useConsoleOptions } from "../console-options";
import { m, useM } from "../i18n";
import { useCapability, useSource } from "../sources/sources-queries";
import {
  isSubject,
  type Subject,
  subjectPath,
  subjectTitle,
} from "../sources/subjects";
import { useTeams } from "../teams/teams-queries";
import { type Locale, useLocale } from "../theme/locale-store";
import { Link, useLocation } from "./routing";
import { TEAM_PAGES, TEAM_SECTIONS, type TeamSection } from "./team-pages";

interface Crumb {
  readonly label: string;
  /** Where it leads; the last one is the page that is open, and leads nowhere. */
  readonly to?: string;
}

export function navLabel(label: string): string {
  switch (label) {
    case "Home":
      return m.shell_nav_home();
    case "Data":
      return m.shell_nav_data();
    case "Apps":
      return m.shell_nav_apps();
    case "Agents":
      return m.shell_nav_agents();
    case "Activity":
      return m.shell_nav_activity();
    case "Developers":
      return m.shell_nav_developers();
    case "Settings":
      return m.shell_nav_settings();
    case "Connect":
      return m.shell_tab_connect();
    case "Custom APIs":
      return m.shell_tab_custom_apis();
    case "Members":
      return m.shell_tab_members();
    default:
      return label;
  }
}

/** Where the person is, from the team to the page, so that the bar above the page says it. */
export function Breadcrumbs() {
  const { pathname } = useLocation();
  const locale = useLocale((state) => state.locale);
  useM();
  const { teams } = useTeams();
  const { teamPages = [] } = useConsoleOptions();
  // A source is data or an app, which its page is under; the page says which once it is known.
  const parts = pathname.split("/").filter((part) => part !== "");
  const onSource =
    parts[0] === "teams" && parts[2] === "providers" && parts[3] !== undefined;
  const { source } = useSource(parts[1] ?? "", parts[3] ?? "", {
    enabled: onSource,
  });
  const onCapability =
    parts[0] === "teams" && parts[2] === "data" && parts[3] === "capabilities";
  const { capability } = useCapability(parts[1] ?? "", parts[4] ?? "", {
    enabled: onCapability && parts[4] !== undefined,
  });
  const crumbs = crumbsOf(
    pathname,
    teams ?? [],
    [...TEAM_PAGES, ...teamPages],
    TEAM_SECTIONS,
    source?.provider,
    capability,
    locale,
  );
  if (crumbs.length === 0) return null;
  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.label}>
            {index > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {index < crumbs.length - 1 && crumb.to !== undefined ? (
                <BreadcrumbLink render={<Link to={crumb.to} />}>
                  {crumb.label}
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** An id is long, and the start of it is what is recognised. */
function shortened(id: string): string {
  return id.length > 16 ? `${id.slice(0, 15)}…` : id;
}

function crumbsOf(
  pathname: string,
  teams: readonly { id: string; name: string }[],
  pages: readonly { path: string; label: string; labelZh?: string }[],
  sections: readonly TeamSection[],
  source: { name: string; title: string; kind: "data" | "app" } | undefined,
  capability:
    | { name: string; title: string; summary: string; subject: Subject }
    | undefined,
  locale: Locale,
): Crumb[] {
  const parts = pathname.split("/").filter((part) => part !== "");
  if (parts[0] === "admin" && parts[1] === "users")
    return [{ label: m.shell_admin_group() }, { label: m.users_title() }];
  if (parts[0] !== "teams") return [];
  if (parts[1] === "new") return [{ label: m.common_create_team() }];
  const team = teams.find((one) => one.id === parts[1]);
  if (team === undefined) return [];
  const home = `/teams/${team.id}`;
  const at = parts[2] ? `/${parts[2]}` : "";
  // A section's tab is named as the tab is, not shortened as an id would be.
  const section = sections.find((one) => one.path === at);
  if (section !== undefined) {
    const tab = section.tabs.find((one) => one.path === `/${parts[3]}`);
    return [
      { label: team.name, to: home },
      { label: navLabel(section.label), to: `${home}${section.path}` },
      ...(tab === undefined ? [] : [{ label: navLabel(tab.label) }]),
    ];
  }
  // A subject is under the data, and a capability under its subject.
  if (
    parts[2] === "data" &&
    (parts[3] === "subjects" || parts[3] === "capabilities") &&
    parts[4] !== undefined
  ) {
    const data = pages.find((one) => one.path === "/data");
    const id = decodeURIComponent(parts[4]);
    const subject = parts[3] === "subjects" ? id : capability?.subject;
    const subjectCrumb =
      subject === undefined
        ? []
        : [
            {
              label: isSubject(subject)
                ? subjectTitle(subject, locale)
                : subject,
              ...(parts[3] === "subjects"
                ? {}
                : { to: subjectPath(team.id, subject) }),
            },
          ];
    const capTitle =
      capability === undefined
        ? shortened(id)
        : capabilityCopy(
            capability.name,
            { title: capability.title, summary: capability.summary },
            locale,
          ).title;
    return [
      { label: team.name, to: home },
      ...(data === undefined
        ? []
        : [{ label: navLabel(data.label), to: `${home}${data.path}` }]),
      ...subjectCrumb,
      ...(parts[3] === "subjects" ? [] : [{ label: capTitle }]),
    ];
  }
  // A provider is under the page of what it is: data, or an app.
  if (parts[2] === "providers" && parts[3] !== undefined) {
    const isApp = source?.kind === "app";
    const under = isApp ? "/apps" : "/data";
    const page = pages.find((one) => one.path === under);
    const providerTitle =
      source === undefined
        ? shortened(decodeURIComponent(parts[3]))
        : providerCopy(
            source.name,
            { title: source.title, summary: "" },
            locale,
          ).title;
    return [
      { label: team.name, to: home },
      ...(page === undefined
        ? []
        : [
            {
              label: navLabel(page.label),
              to: isApp
                ? `${home}${page.path}`
                : `${home}${page.path}?view=providers`,
            },
          ]),
      { label: providerTitle },
    ];
  }
  const page = pages.find((one) => one.path === at);
  const pageLabel =
    page === undefined
      ? undefined
      : locale === "zh-cn" && page.labelZh
        ? page.labelZh
        : navLabel(page.label);
  return [
    { label: team.name, to: home },
    ...(page === undefined || pageLabel === undefined
      ? []
      : [{ label: pageLabel, to: `${home}${page.path}` }]),
    // Something of the page that is open, such as one call.
    ...(page !== undefined && parts[3] !== undefined
      ? [{ label: shortened(parts[3]) }]
      : []),
  ];
}
