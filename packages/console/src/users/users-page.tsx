import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@duang-ai/ui/components/input-group";
import { Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { useM } from "../i18n";
import { useSession } from "../session/session-queries";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { ConfirmUserActionDialog } from "./confirm-user-action-dialog";
import { CreateUserDialog } from "./create-user-dialog";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { useDebounced } from "./use-debounced";
import { userProblemMessage, usersProblemMessage } from "./user-problems";
import { type User, useUserAction, useUsers } from "./users-queries";
import { type Choice, UsersTable } from "./users-table";

/** The people who can sign in to this deployment, for whoever administers them. */
export function UsersPage() {
  const { session } = useSession();
  const t = useM();
  const [search, setSearch] = useState("");
  const wanted = useDebounced(search.trim(), 250);
  const users = useUsers(wanted);
  const [adding, setAdding] = useState(false);
  const action = useUserAction();
  const [asked, setAsked] = useState<{
    user: User;
    choice: "reset_password" | "ban" | "sign_out" | "remove";
  } | null>(null);

  // What is asked about first is asked about; what is easily undone is done.
  function choose(user: User, choice: Choice) {
    if (
      choice === "make_administrator" ||
      choice === "remove_administrator" ||
      choice === "unban"
    )
      action.act(choice, user.id);
    else setAsked({ user, choice });
  }

  return (
    <Page>
      <PageHeader
        title={t.users_title()}
        description={t.users_description()}
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlus />
            {t.users_add_button()}
          </Button>
        }
      />

      <InputGroup className="max-w-md">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label={t.users_search_aria()}
          placeholder={t.users_search_placeholder()}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </InputGroup>

      {action.problem !== null && (
        <Alert variant="destructive">
          <AlertDescription>
            {userProblemMessage(action.problem)}
          </AlertDescription>
        </Alert>
      )}

      {users.problem !== null ? (
        <LoadFailure onRetry={users.retry}>
          {usersProblemMessage(users.problem)}
        </LoadFailure>
      ) : users.users === undefined ? (
        <Loading />
      ) : users.users.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Search />
            </EmptyMedia>
            <EmptyTitle>{t.users_empty_title()}</EmptyTitle>
            <EmptyDescription>
              {t.users_empty_desc({ query: wanted })}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <UsersTable
            users={users.users}
            you={session?.user.id}
            onChoose={choose}
          />
          {users.more && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                pending={users.loadingMore}
                onClick={users.loadMore}
              >
                {t.users_show_more({
                  shown: String(users.users.length),
                  total: String(users.total),
                })}
              </Button>
            </div>
          )}
        </>
      )}

      {adding && <CreateUserDialog onClose={() => setAdding(false)} />}
      {asked?.choice === "reset_password" && (
        <ResetPasswordDialog
          target={asked.user}
          onClose={() => setAsked(null)}
        />
      )}
      {asked && asked.choice !== "reset_password" && (
        <ConfirmUserActionDialog
          action={asked.choice}
          target={asked.user}
          onClose={() => setAsked(null)}
        />
      )}
    </Page>
  );
}
