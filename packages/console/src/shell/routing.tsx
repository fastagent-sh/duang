import {
  Outlet,
  Link as TanStackLink,
  useRouterState,
  useLocation as useTanStackLocation,
  useNavigate as useTanStackNavigate,
  useParams as useTanStackParams,
} from "@tanstack/react-router";
import {
  type ComponentPropsWithoutRef,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

export { Outlet };

interface ParsedTarget {
  readonly to: string;
  readonly search?: Record<string, string>;
  readonly hash?: string;
}

function parseTarget(href: string): ParsedTarget {
  const hashIndex = href.indexOf("#");
  const withoutHash = hashIndex === -1 ? href : href.slice(0, hashIndex);
  const hash = hashIndex === -1 ? undefined : href.slice(hashIndex + 1);
  const queryIndex = withoutHash.indexOf("?");
  const to = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const queryString =
    queryIndex === -1 ? undefined : withoutHash.slice(queryIndex + 1);
  if (queryString === undefined || queryString === "") {
    return { to, ...(hash !== undefined && { hash }) };
  }
  const search: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(queryString).entries()) {
    search[key] = value;
  }
  return { to, search, ...(hash !== undefined && { hash }) };
}

export type LinkProps = Omit<
  ComponentPropsWithoutRef<typeof TanStackLink>,
  "to" | "search" | "hash" | "replace" | "state"
> & {
  readonly to: string;
  readonly replace?: boolean;
  readonly state?: unknown;
};

export function Link({ to, replace, state, ...rest }: LinkProps) {
  const target = parseTarget(to);
  return (
    <TanStackLink
      // Dynamic console paths span workspace routes mounted by host apps.
      to={target.to as never}
      {...(target.search !== undefined && { search: target.search as never })}
      {...(target.hash !== undefined && { hash: target.hash })}
      {...(replace !== undefined && { replace })}
      {...(state !== undefined && { state: state as never })}
      {...rest}
    />
  );
}

/**
 * Leads to `to` once it is shown, and again only when `to` changes. TanStack's own `Navigate`
 * navigates whenever its props are a new object, which is on every render.
 */
export function Navigate({
  to,
  replace,
  state,
}: {
  readonly to: string;
  readonly replace?: boolean;
  readonly state?: unknown;
}) {
  const navigate = useNavigate();
  const options = {
    ...(replace !== undefined && { replace }),
    ...(state !== undefined && { state }),
  };
  const latest = useRef(options);
  latest.current = options;
  useLayoutEffect(() => {
    navigate(to, latest.current);
  }, [navigate, to]);
  return null;
}

export interface ConsoleLocation {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  readonly state: unknown;
}

/**
 * The location of what is shown. TanStack's own `location` is already the next one while a
 * navigation is pending, when the pages of the previous one are still shown: a guard that reads
 * it would send the person on from where it is sending them to, and again from there, forever.
 */
export function useLocation(): ConsoleLocation {
  const loc = useRouterState({
    select: (state) => state.resolvedLocation ?? state.location,
  });
  return {
    pathname: loc.pathname,
    search: loc.searchStr,
    hash: loc.hash,
    state: loc.state,
  };
}

export function useNavigate(): (
  to: string,
  options?: { readonly replace?: boolean; readonly state?: unknown },
) => void {
  const navigate = useTanStackNavigate();
  return useCallback(
    (
      to: string,
      options?: { readonly replace?: boolean; readonly state?: unknown },
    ) => {
      const target = parseTarget(to);
      void navigate({
        to: target.to as never,
        ...(target.search !== undefined && { search: target.search as never }),
        ...(target.hash !== undefined && { hash: target.hash }),
        ...(options?.replace !== undefined && { replace: options.replace }),
        ...(options?.state !== undefined && { state: options.state as never }),
      });
    },
    [navigate],
  );
}

export function useParams(): Readonly<Record<string, string | undefined>> {
  return useTanStackParams({ strict: false }) as Readonly<
    Record<string, string | undefined>
  >;
}

export function useSearchParams(): readonly [
  URLSearchParams,
  (
    next: URLSearchParams | ((previous: URLSearchParams) => URLSearchParams),
  ) => void,
] {
  const loc = useTanStackLocation();
  const navigate = useTanStackNavigate();
  const params = useMemo(
    () => new URLSearchParams(loc.searchStr),
    [loc.searchStr],
  );

  const setParams = useCallback(
    (
      next: URLSearchParams | ((previous: URLSearchParams) => URLSearchParams),
    ) => {
      const updated =
        typeof next === "function"
          ? next(new URLSearchParams(loc.searchStr))
          : next;
      const search: Record<string, string> = {};
      for (const [key, value] of updated.entries()) {
        search[key] = value;
      }
      void navigate({
        to: loc.pathname as never,
        search: search as never,
        replace: true,
      });
    },
    [loc.pathname, loc.searchStr, navigate],
  );

  return [params, setParams] as const;
}

export function usePathActive(path: string, end = true): boolean {
  const pathname = useTanStackLocation({
    select: (state) => state.pathname,
  });
  const normalizedPath =
    path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const normalizedCurrent =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  if (end) return normalizedCurrent === normalizedPath;
  return (
    normalizedCurrent === normalizedPath ||
    normalizedCurrent.startsWith(`${normalizedPath}/`)
  );
}

export function useMatchedTeamId(): string | undefined {
  const pathname = useTanStackLocation({
    select: (state) => state.pathname,
  });
  const match = /^\/teams\/([^/]+)(?:\/|$)/.exec(pathname);
  return match?.[1] === undefined ? undefined : decodeURIComponent(match[1]);
}
