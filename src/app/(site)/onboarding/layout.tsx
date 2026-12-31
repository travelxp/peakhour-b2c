"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/lib/utils";
import { PeakhourLogo } from "@/components/shared/peakhour-logo";
import { SetupSteps } from "@/components/onboarding/setup-parts";
import { SessionProviders } from "@/providers/session-providers";

/**
 * Four-step onboarding shell, in the Console's look. No sidebar: the business does not exist yet, so there is nothing to go to.
 *
 * The route slugs map: add-business is the historical first step
 * (renamed visually to "Start"), about is the AI-extracted profile
 * confirmation, brand-kit is the optional, skippable Brand Kit pre-fill
 * (Drive B2), and launch is the friendly hand-off where the
 * background pipeline finishes while the user can already use the app.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProviders>
      <OnboardingShell>{children}</OnboardingShell>
    </SessionProviders>
  );
}

function OnboardingShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-background supports-[min-height:100dvh]:min-h-dvh">
      <div className="mx-auto max-w-[712px] px-4 pb-6">
        <header className="flex min-h-[51px] flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b py-3">
          <Link href="/" className="flex items-center" aria-label={`${SITE.name} home`}>
            <PeakhourLogo className="h-[26px] w-auto" decorative />
          </Link>
          <SetupSteps pathname={pathname} />
        </header>
        <main className="pt-3.5">{children}</main>
      </div>
    </div>
  );
}
