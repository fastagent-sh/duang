import { Button } from "@duang-ai/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duang-ai/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useGrants } from "../grants/grants-queries";
import { useM } from "../i18n";
import { ConnectAgent } from "../overview/connect-agent";
import { useTeam } from "../teams/team-layout";

/** The one way to add an agent: an MCP client that signs in, or a program given an API key. */
export function AddAgentMenu({ onProgram }: { onProgram(): void }) {
  const team = useTeam();
  const t = useM();
  const [mcp, setMcp] = useState(false);
  // While the guide is open an agent is about to sign in: the list behind it shows it when it does.
  useGrants(team.id, { poll: mcp });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
          <Plus />
          {t.agents_add_menu()}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setMcp(true)}>
            {t.agents_add_mcp()}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onProgram}>
            {t.agents_add_program()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={mcp} onOpenChange={setMcp}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t.agents_add_mcp_title()}</DialogTitle>
            <DialogDescription>{t.agents_add_mcp_desc()}</DialogDescription>
          </DialogHeader>
          <ConnectAgent />
        </DialogContent>
      </Dialog>
    </>
  );
}
