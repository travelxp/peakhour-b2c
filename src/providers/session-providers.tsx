"use client";

import { QueryProvider } from "@/providers/query-provider";
import { AuthProvider } from "@/providers/auth-provider";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Sign-in, react-query and tooltips, for the layouts that need them. ★Not the root layout: every public page then shipped and
 * ran them (audit 2026-12-31). A new route that calls useAuth or react-query wraps itself here (session-routes.test.ts).
 */
export function SessionProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <TooltipProvider>{children}</TooltipProvider>
      </AuthProvider>
    </QueryProvider>
  );
}
