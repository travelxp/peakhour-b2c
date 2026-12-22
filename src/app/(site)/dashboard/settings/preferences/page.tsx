"use client";

import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { useAuth } from "@/providers/auth-provider";
import { LoadingState } from "@/components/console/page-states";
import { AvatarPicker } from "@/components/dashboard/avatar-picker";
import { InboxAlertsCard } from "@/components/inbox/inbox-alerts-card";
import { HelpfulEmailsCard } from "@/components/settings/helpful-emails-card";
import { DateFormatCard } from "./_components/date-format-card";

/**
 * Settings > Preferences (T5). One save behaviour for the whole page: every control saves the moment it changes and goes back with a plain
 * message if the server refuses. There is no Save button.
 */
export default function PreferencesPage() {
  const { user, org, orgs } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role ?? null;

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Preferences"
        description="How you appear, how dates are written, and which emails you get. These are yours: a teammate's choices never change them."
      />
      {!user ? (
        <LoadingState shape="form" label="Loading your preferences" />
      ) : (
        <>
          {/* ★ON THIS PAGE RATHER THAN SETTINGS > GENERAL. Everything above the business card is scoped to the signed-in USER; General is
              scoped to the ORG. An avatar there would be the only personal control among business ones. */}
          <AvatarPicker />
          <DateFormatCard />
          {/* personal, like the rest of the page; owners and admins see all four switches, an editor one, a viewer none */}
          <InboxAlertsCard role={role} />
          {/* PE-14: the BUSINESS's weekly listings summary and tips. An owner or admin changes it; the email's opt-out link moves the same switch. */}
          <HelpfulEmailsCard role={role} />
        </>
      )}
    </PageShell>
  );
}
