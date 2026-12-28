import {
  CenteredPanel,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { m, useM } from "../i18n";
import { useSearchParams } from "../shell/routing";

// Said in the page's words: what comes with the address is whatever the sender chose.
const MESSAGES: Record<string, () => string> = {
  invalid_redirect: () => m.oauth_error_invalid_redirect(),
  invalid_client: () => m.oauth_error_invalid_client(),
  client_disabled: () => m.oauth_error_client_disabled(),
};

/** Where the server sends a person when there is no one safe to send them back to. */
export function AuthErrorPage() {
  const [params] = useSearchParams();
  const t = useM();
  const code = params.get("error") ?? "";
  const message = MESSAGES[code];
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>{t.oauth_error_title()}</CenteredPanelTitle>
          <CenteredPanelDescription>
            {message ? message() : t.oauth_error_fallback()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
      </CenteredPanel>
    </main>
  );
}
