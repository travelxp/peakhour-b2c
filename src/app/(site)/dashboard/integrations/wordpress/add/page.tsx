"use client";

import { useAuth } from "@/providers/auth-provider";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { AddWordPressSite } from "./_components/add-site";

export default function AddWordPressSitePage() {
  const { user, org, business } = useAuth();
  return (
    <PageShell>
      <PageHeader
        title="Add your WordPress site"
        description={
          business ? (
            <>
              It will be linked to <b>{business.name}</b>.
            </>
          ) : undefined
        }
      />
      {user && org && business ? (
        // Keyed on the account and business: nothing typed or awaited carries over a switch.
        <AddWordPressSite key={`${org._id}:${business._id}`} userId={user._id} orgId={org._id} businessId={business._id} businessName={business.name} />
      ) : (
        <LoadingState shape="form" />
      )}
    </PageShell>
  );
}
