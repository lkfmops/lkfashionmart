import type { ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  getInitialAccess,
  getInitialSession,
  hasAdminAccess,
} from "@/features/auth/auth-session";
import { AdminSidebar } from "@/features/admin/admin-sidebar";
import { Toaster } from "@/components/ui/toast";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const [session, access] = await Promise.all([
    getInitialSession(),
    getInitialAccess(),
  ]);
  // Validate the session on the server before rendering any admin UI, as
  // Better Auth's Next.js guide requires. /access/me only answers for a valid
  // Better Auth session, so a missing result means "not signed in". The API
  // still enforces every permission on its own routes.
  if (!access) redirect("/account");
  if (!hasAdminAccess(access)) redirect("/");
  const defaultOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <TooltipProvider>
      <SidebarProvider
        className="print:block print:min-h-0 print:w-full print:bg-white"
        defaultOpen={defaultOpen}
      >
        <AdminSidebar
          permissions={access?.permissions ?? []}
          user={
            session?.user
              ? { name: session.user.name, email: session.user.email }
              : null
          }
        />
        <SidebarInset className="min-w-0 print:block print:min-h-0 print:w-full print:bg-white">
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 print:hidden">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <p className="text-sm font-medium text-foreground">
              Administration
            </p>
          </header>
          <div className="min-w-0 flex-1 bg-background p-4 text-foreground sm:p-6 lg:p-8 print:block print:min-h-0 print:w-full print:bg-white print:p-0 print:text-black">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
      {/* Toasts are admin-only; keeping the toaster out of the root
          layout keeps its JS off every storefront page. */}
      <Toaster />
    </TooltipProvider>
  );
}
