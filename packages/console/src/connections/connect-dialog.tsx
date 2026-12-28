import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import { useEffect, useRef } from "react";
import { useM } from "../i18n";
import { leaveTo } from "../oauth/leave-to";
import { Loading } from "../shell/loading";
import { useNavigate } from "../shell/routing";
import { ApproveForm } from "./approve-form";
import {
  connectProblemMessage,
  linkProblemMessage,
} from "./connection-problems";
import {
  type ConnectableProvider,
  useConnectAccount,
  useOpenConnectionLink,
  useStartApproval,
} from "./connections-queries";
import { SecretForm } from "./secret-form";

/** Where a member pastes the secret of an account, or of the one that stopped working. */
export function ConnectDialog({
  team,
  provider,
  repairing,
  onClose,
}: {
  team: { id: string; name: string };
  provider: ConnectableProvider;
  /** The connection whose secret this replaces. */
  repairing?: { id: string; name: string };
  onClose(): void;
}) {
  const t = useM();
  const navigate = useNavigate();
  const { connect, pending, problem } = useConnectAccount(team.id);
  const approval = useStartApproval();
  const linkOpener = useOpenConnectionLink(team.id);
  const openedRef = useRef(false);

  const supportsOAuth = provider.supports_oauth ?? provider.kind === "oauth";
  const supportsApiKey =
    provider.supports_api_key ?? provider.kind === "api_key";
  const needsFullSetup =
    (supportsOAuth && supportsApiKey) ||
    provider.oauth_app?.ownership === "team";

  useEffect(() => {
    if (!needsFullSetup || openedRef.current) return;
    openedRef.current = true;
    linkOpener.open(
      {
        provider: provider.name,
        ...(repairing === undefined ? {} : { repairs: repairing.id }),
      },
      (token) => {
        onClose();
        navigate(`/connect/${encodeURIComponent(token)}`);
      },
    );
  }, [needsFullSetup, provider.name, repairing, linkOpener, onClose, navigate]);

  const oauth = provider.kind === "oauth";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-3">
            <EntityMark name={provider.title} image={provider.logo} />
            <DialogTitle>
              {repairing === undefined
                ? t.conn_dialog_title_connect({ title: provider.title })
                : t.conn_dialog_title_reconnect({ title: provider.title })}
            </DialogTitle>
          </div>
          <DialogDescription>
            {repairing !== undefined
              ? oauth
                ? t.conn_dialog_desc_repair_oauth({
                    name: repairing.name,
                    teamName: team.name,
                  })
                : t.conn_dialog_desc_repair_secret({
                    name: repairing.name,
                    teamName: team.name,
                  })
              : oauth
                ? t.conn_dialog_desc_new_oauth({
                    title: provider.title,
                    teamName: team.name,
                  })
                : t.conn_dialog_desc_new_secret({ teamName: team.name })}
          </DialogDescription>
        </DialogHeader>
        {needsFullSetup ? (
          linkOpener.problem !== null ? (
            <div className="grid gap-3">
              <Alert variant="destructive">
                <AlertDescription>
                  {linkProblemMessage(linkOpener.problem)}
                </AlertDescription>
              </Alert>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  {t.common_cancel()}
                </Button>
                <Button
                  type="button"
                  pending={linkOpener.pending}
                  onClick={() =>
                    linkOpener.open(
                      {
                        provider: provider.name,
                        ...(repairing === undefined
                          ? {}
                          : { repairs: repairing.id }),
                      },
                      (token) => {
                        onClose();
                        navigate(`/connect/${encodeURIComponent(token)}`);
                      },
                    )
                  }
                >
                  {t.common_retry()}
                </Button>
              </div>
            </div>
          ) : (
            <Loading />
          )
        ) : oauth ? (
          <ApproveForm
            provider={provider}
            problem={
              approval.problem === null
                ? null
                : linkProblemMessage(approval.problem)
            }
            pending={approval.pending}
            onCancel={onClose}
            onApprove={() =>
              approval.start(
                {
                  teamId: team.id,
                  provider: provider.name,
                  ...(repairing === undefined ? {} : { repairs: repairing.id }),
                },
                leaveTo,
              )
            }
          />
        ) : (
          <SecretForm
            provider={provider}
            problem={problem === null ? null : connectProblemMessage(problem)}
            pending={pending}
            onCancel={onClose}
            onSubmit={(given) =>
              connect(
                {
                  provider: provider.name,
                  ...given,
                  ...(repairing === undefined ? {} : { repairs: repairing.id }),
                },
                onClose,
              )
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
