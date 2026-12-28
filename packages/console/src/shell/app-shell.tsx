import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@duang-ai/ui/components/sidebar";
import { AppSidebar } from "./app-sidebar";
import { Breadcrumbs } from "./breadcrumbs";
import { Outlet } from "./routing";

/** What every page of a signed-in person has around it. */
export function AppShell() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
          <SidebarTrigger />
          <Breadcrumbs />
        </header>
        <main className="p-4 md:px-8 md:py-6">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
