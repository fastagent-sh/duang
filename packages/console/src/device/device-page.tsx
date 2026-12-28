import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelFooter,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { Field, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { type FormEvent, useState } from "react";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useNavigate, useSearchParams } from "../shell/routing";
import { useActiveTeam } from "../teams/active-team-store";
import { useTeams } from "../teams/teams-queries";
import { deviceProblemMessage } from "./device-problems";
import { useAnswerDevice, useDeviceRequest } from "./device-queries";
import { shownCode } from "./user-code";

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      {children}
    </main>
  );
}

/**
 * Where a person answers a device that asked for access, usually a terminal. The link a terminal
 * prints carries the code, so that it need not be typed, and never answers for the person: they
 * compare the code, choose the team and say yes, each of them, every time.
 */
export function DevicePage() {
  const [params] = useSearchParams();
  const userCode = params.get("user_code")?.trim() ?? "";
  return userCode === "" ? <EnterCode /> : <Request userCode={userCode} />;
}

function EnterCode() {
  const navigate = useNavigate();
  const t = useM();
  const [typed, setTyped] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    navigate(`/device?user_code=${encodeURIComponent(typed.trim())}`);
  }
  return (
    <Page>
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>{t.device_title()}</CenteredPanelTitle>
          <CenteredPanelDescription>
            {t.device_enter_code_description()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelContent>
          <form className="grid gap-4" onSubmit={submit}>
            <Field>
              <FieldLabel htmlFor="user-code">
                {t.device_code_label()}
              </FieldLabel>
              <Input
                id="user-code"
                required
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={16}
                className="font-mono tracking-widest"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
            <Button type="submit">{t.common_continue()}</Button>
          </form>
        </CenteredPanelContent>
      </CenteredPanel>
    </Page>
  );
}

type DeviceOutcome =
  | { readonly kind: "approved"; readonly teamId: string }
  | { readonly kind: "denied" };

function Request({ userCode }: { userCode: string }) {
  const t = useM();
  const { deviceRequest, problem, retry } = useDeviceRequest(userCode);
  const teams = useTeams();
  const [answered, setAnswered] = useState<DeviceOutcome | null>(null);
  const answer = useAnswerDevice(userCode);

  if (answered !== null) return <Done answered={answered} />;
  if (problem !== null || teams.problem !== null)
    return (
      <Page>
        <CenteredPanel>
          <CenteredPanelHeader>
            <CenteredPanelTitle>{t.device_title()}</CenteredPanelTitle>
          </CenteredPanelHeader>
          <CenteredPanelContent className="gap-3">
            {problem === null || problem === "unreachable" ? (
              <LoadFailure
                onRetry={() => {
                  retry();
                  teams.retry();
                }}
              >
                {deviceProblemMessage(problem ?? "unreachable")}
              </LoadFailure>
            ) : (
              <Alert variant="destructive">
                <AlertDescription>
                  {deviceProblemMessage(problem)}
                </AlertDescription>
              </Alert>
            )}
            <Link
              to="/device"
              className={buttonVariants({ variant: "outline" })}
            >
              {t.device_enter_another_code()}
            </Link>
          </CenteredPanelContent>
        </CenteredPanel>
      </Page>
    );
  if (deviceRequest === undefined || teams.teams === undefined)
    return (
      <Page>
        <Loading />
      </Page>
    );

  const code = shownCode(deviceRequest.userCode);
  // Anyone else who has the code is told no more than that it exists.
  if (!deviceRequest.mine || deviceRequest.status !== "pending")
    return (
      <Page>
        <CenteredPanel>
          <CenteredPanelHeader>
            <CenteredPanelTitle>{t.device_title()}</CenteredPanelTitle>
            <CenteredPanelDescription>
              {deviceRequest.status !== "pending"
                ? deviceProblemMessage("answered")
                : deviceProblemMessage("not_yours")}
            </CenteredPanelDescription>
          </CenteredPanelHeader>
          <CenteredPanelFooter>
            <Link
              to="/device"
              className={buttonVariants({ variant: "outline" })}
            >
              {t.device_enter_another_code()}
            </Link>
          </CenteredPanelFooter>
        </CenteredPanel>
      </Page>
    );

  const label =
    deviceRequest.label === "" ? t.device_default_label() : deviceRequest.label;
  const next = `/device?user_code=${encodeURIComponent(deviceRequest.userCode)}`;
  return (
    <Page>
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>{t.device_confirm_title()}</CenteredPanelTitle>
          <CenteredPanelDescription>
            {t.device_confirm_description()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelContent>
          <p className="text-center font-mono text-3xl tracking-widest">
            <span className="sr-only">{t.device_code_label()}: </span>
            <span data-testid="user-code">{code}</span>
          </p>
          <p className="text-sm">{t.device_self_name_note({ label })}</p>
          <p className="text-sm text-muted-foreground">
            {t.device_scope_note()}
          </p>
          {teams.teams.length === 0 ? (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground">
                {t.device_no_teams()}
              </p>
              <Link
                to={`/welcome?next=${encodeURIComponent(next)}`}
                className={buttonVariants()}
              >
                {t.common_create_team()}
              </Link>
            </div>
          ) : (
            <div className="grid gap-2">
              <p className="text-sm font-medium">
                {t.device_approve_for_heading()}
              </p>
              {teams.teams.map((team) => (
                <Button
                  key={team.id}
                  variant="outline"
                  pending={answer.approving === team.id}
                  disabled={answer.pending}
                  onClick={() =>
                    answer.approve(team.id, () => {
                      useActiveTeam.getState().remember(team.id);
                      setAnswered({ kind: "approved", teamId: team.id });
                    })
                  }
                >
                  {t.device_approve_for({ teamName: team.name })}
                </Button>
              ))}
            </div>
          )}
          {answer.problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {deviceProblemMessage(answer.problem)}
              </AlertDescription>
            </Alert>
          )}
        </CenteredPanelContent>
        <CenteredPanelFooter>
          <Button
            variant="outline"
            pending={answer.denying}
            disabled={answer.pending}
            onClick={() => answer.deny(() => setAnswered({ kind: "denied" }))}
          >
            {t.common_deny()}
          </Button>
        </CenteredPanelFooter>
      </CenteredPanel>
    </Page>
  );
}

function Done({ answered }: { answered: DeviceOutcome }) {
  const t = useM();
  const consoleTarget =
    answered.kind === "approved"
      ? `/teams/${encodeURIComponent(answered.teamId)}`
      : "/";
  return (
    <Page>
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>
            {answered.kind === "approved"
              ? t.device_approved_title()
              : t.device_denied_title()}
          </CenteredPanelTitle>
          <CenteredPanelDescription>
            {answered.kind === "approved"
              ? t.device_approved_description()
              : t.device_denied_description()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelFooter>
          <Link
            to={consoleTarget}
            className={buttonVariants({ variant: "outline" })}
          >
            {t.common_open_console()}
          </Link>
        </CenteredPanelFooter>
      </CenteredPanel>
    </Page>
  );
}
