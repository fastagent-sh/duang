import { useConsoleOptions } from "../console-options";
import { useM } from "../i18n";
import { withNext } from "../lib/return-path";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Navigate, Outlet, useLocation } from "../shell/routing";
import { useSession } from "./session-queries";

/** What is behind it is for people who are signed in; anyone else is sent to sign in. */
export function RequireSession() {
  const { session, problem, retry } = useSession();
  const { signInPath = "/sign-in" } = useConsoleOptions();
  const location = useLocation();
  const t = useM();
  if (problem !== null)
    return (
      <div className="p-8">
        <LoadFailure onRetry={retry}>
          {problem === "unreachable"
            ? t.common_server_unreachable()
            : t.session_check_failed()}
        </LoadFailure>
      </div>
    );
  if (session === undefined)
    return (
      <div className="p-8">
        <Loading />
      </div>
    );
  if (session === null)
    return (
      <Navigate
        to={withNext(signInPath, `${location.pathname}${location.search}`)}
        replace
        state={{ from: location }}
      />
    );
  return <Outlet />;
}
