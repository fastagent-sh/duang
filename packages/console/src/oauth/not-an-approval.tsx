import {
  CenteredPanel,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { useM } from "../i18n";

/** What a page of the approval says when it was not opened by the server, which alone can make its address. */
export function NotAnApproval() {
  const t = useM();
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>
            {t.oauth_not_approval_title()}
          </CenteredPanelTitle>
          <CenteredPanelDescription>
            {t.oauth_not_approval_description()}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
      </CenteredPanel>
    </main>
  );
}
