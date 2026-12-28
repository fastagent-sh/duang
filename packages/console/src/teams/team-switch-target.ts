export interface TeamSwitchOptions {
  /** Extra sidebar paths registered by an embedding host (e.g. `["/billing"]`). */
  readonly extraPaths?: readonly string[];
  /** Returns true when a provider name belongs only to the source team (a custom API). */
  readonly isCustomProvider?: (provider: string) => boolean;
}

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (trimmed === "" || trimmed === "/") return "";
  const withLead = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLead.endsWith("/") ? withLead.slice(0, -1) : withLead;
}

/**
 * Computes the destination path when switching from one team to another in the console sidebar.
 * Preserves sections and global catalog views while stepping back from team-specific leaf
 * resources (activity call IDs, custom team APIs) so switching teams never lands on a 404.
 */
export function teamSwitchPath(
  pathname: string,
  fromTeamId: string | undefined,
  toTeamId: string,
  options: TeamSwitchOptions = {},
): string {
  const base = `/teams/${encodeURIComponent(toTeamId)}`;
  if (fromTeamId === undefined || fromTeamId === "") return base;

  const clean = normalizePath(pathname);
  const segments = clean.split("/").filter((part) => part.length > 0);
  if (segments[0] !== "teams" || segments[1] === undefined) return base;
  if (safeDecode(segments[1]) !== fromTeamId) return base;

  const section = segments[2];
  if (section === undefined) return base;

  switch (section) {
    case "apps":
      return `${base}/apps`;
    case "agents":
      return `${base}/agents`;
    case "activity":
      return `${base}/activity`;
    case "data": {
      const sub = segments[3];
      const leaf = segments[4] !== undefined ? safeDecode(segments[4]) : null;
      if (sub === "subjects" && leaf !== null && leaf.length > 0) {
        return `${base}/data/subjects/${encodeURIComponent(leaf)}`;
      }
      if (sub === "capabilities" && leaf !== null && leaf.length > 0) {
        return `${base}/data/capabilities/${encodeURIComponent(leaf)}`;
      }
      return `${base}/data`;
    }
    case "developers": {
      const tab = segments[3];
      if (tab === "connect") return `${base}/developers/connect`;
      if (tab === "apis") return `${base}/developers/apis`;
      return `${base}/developers`;
    }
    case "settings": {
      const tab = segments[3];
      if (tab === "members") return `${base}/settings/members`;
      return `${base}/settings`;
    }
    case "providers": {
      const provider =
        segments[3] !== undefined ? safeDecode(segments[3]) : null;
      if (provider === null || provider.length === 0) return `${base}/apps`;
      if (options.isCustomProvider?.(provider) === true) {
        return `${base}/developers/apis`;
      }
      return `${base}/providers/${encodeURIComponent(provider)}`;
    }
    default: {
      const rest = `/${segments.slice(2).join("/")}`;
      for (const extra of options.extraPaths ?? []) {
        const normalized = normalizePath(extra);
        if (normalized === "") continue;
        if (rest === normalized || rest.startsWith(`${normalized}/`)) {
          return `${base}${normalized}`;
        }
      }
      return base;
    }
  }
}
