import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Logo } from "@duang-ai/ui/blocks/logo";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { type FormEvent, useState } from "react";
import { DEFAULT_PRODUCT_NAME, useConsoleOptions } from "../console-options";
import { m, useM } from "../i18n";
import { returnPathOf } from "../lib/return-path";
import { signedQueryOf } from "../oauth/signed-query";
import { LocaleToggle } from "../shell/locale-toggle";
import { Navigate, useLocation } from "../shell/routing";
import { type SignInProblem, useSession, useSignIn } from "./session-queries";

const MESSAGES: Record<SignInProblem, () => string> = {
  wrong_credentials: () => m.sign_in_err_wrong_credentials(),
  blocked: () => m.sign_in_err_blocked(),
  too_many_attempts: () => m.sign_in_err_too_many_attempts(),
  unreachable: () => m.common_server_unreachable(),
  failed: () => m.sign_in_err_failed(),
};

export function SignInPage() {
  const { session } = useSession();
  const t = useM();
  const { productName = DEFAULT_PRODUCT_NAME } = useConsoleOptions();
  const location = useLocation();
  const { signIn, pending, problem } = useSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  if (session) return <Navigate to={returnPathOf(location)} replace />;

  function submit(event: FormEvent) {
    event.preventDefault();
    signIn(email, password, signedQueryOf(location.search));
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      <CenteredPanel className="max-w-[420px] gap-8 rounded-xl border bg-card p-8 shadow-xs">
        <CenteredPanelHeader className="justify-items-center gap-3 text-center">
          <Logo height="2.5rem" />
          <CenteredPanelTitle>
            {t.sign_in_title({ productName })}
          </CenteredPanelTitle>
          <CenteredPanelDescription>
            {t.sign_in_description()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelContent>
          <form className="grid gap-4" onSubmit={submit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="email">{t.common_email()}</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  required
                  className="h-10"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">
                  {t.common_password()}
                </FieldLabel>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="h-10"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
            </FieldGroup>
            {problem !== null && (
              <Alert variant="destructive">
                <AlertDescription>{MESSAGES[problem]()}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" size="lg" pending={pending}>
              {t.common_sign_in()}
            </Button>
          </form>
        </CenteredPanelContent>
      </CenteredPanel>
      <div className="w-full max-w-[420px]">
        <LocaleToggle />
      </div>
    </main>
  );
}
