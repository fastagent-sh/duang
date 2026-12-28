import { Navigate, useParams } from "./routing";

/**
 * A team's page that moved, at the address it had before: it leads to where the page is now, and
 * the call the old address named, to the same call.
 */
export function Moved({ to }: { to: string }) {
  const { teamId = "", callId } = useParams();
  const call = callId === undefined ? "" : `/${encodeURIComponent(callId)}`;
  return <Navigate replace to={`/teams/${teamId}${to}${call}`} />;
}
