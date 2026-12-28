import { create } from "zustand";
import { persist } from "zustand/middleware";

interface ActiveTeam {
  /** The team the person last had open in this browser, to open it again. */
  readonly teamId: string | null;
  remember(teamId: string): void;
  forget(): void;
}

/** Only this browser knows it: the server keeps no "current team". */
export const useActiveTeam = create<ActiveTeam>()(
  persist(
    (set) => ({
      teamId: null,
      remember: (teamId) => set({ teamId }),
      forget: () => set({ teamId: null }),
    }),
    {
      name: "duang.active-team",
      partialize: ({ teamId }) => ({ teamId }),
    },
  ),
);
