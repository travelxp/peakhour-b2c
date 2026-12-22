"use client";

import { PickZonePrompt } from "@/providers/business-zone-provider";
import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useWhenZoneState } from "@/hooks/use-when-zone";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TabsStrip } from "@/components/console/tabs-strip";
import { VerifiedNumbers } from "@/components/control-plane/verified-numbers";
import { RoutingMatrix } from "@/components/control-plane/routing-matrix";
import { ActivityLedger } from "@/components/control-plane/activity-ledger";
import { ConversationThread } from "@/components/control-plane/conversation-thread";
import {
  memberLabel,
  whatsappTabFromParam,
  whatsappTabHref,
  WHATSAPP_ACTIVITY_TAB,
  WHATSAPP_CONVERSATION_TAB,
  WHATSAPP_SETTINGS_TAB,
  WHATSAPP_TAB_PARAM,
} from "@/lib/control-plane";
import {
  useMerchantContacts,
  useWhatsAppPeople,
  useNotificationDomains,
  useOrgMembers,
  useRoutingMatrix,
} from "@/hooks/use-control-plane";

/**
 * `/dashboard/settings/whatsapp` — §02 and §07 of the interface specification.
 *
 * ── ★★THREE QUESTIONS THE PLATFORM COULD NOT PREVIOUSLY ANSWER ───────────
 *
 * Who at this business may command Peakhour, which of them hears about what,
 * and how they want to be spoken to. ✅**PR-2.5d adds the fourth** — what
 * Peakhour actually did about it, on §07's second tab.
 *
 * ⚠️★★THIS IS FLOW A AND IT IS NOT THE OTHER WHATSAPP IN THIS DASHBOARD.
 * `/dashboard/content/whatsapp` is Flow B — the merchant messaging their own
 * shoppers, from the merchant's own WABA. **This page is Peakhour messaging the
 * merchant, from Peakhour's number**, and the whole point of the control plane
 * is that the two never mix. The one place they meet on this page is the
 * `whatsapp` CHANNEL row in the matrix, which is labelled "(your customers)"
 * for exactly that reason.
 *
 * ── 🚫★★WHAT §02 DRAWS THAT THIS PAGE DELIBERATELY DOES NOT ──────────────
 *
 * ★**The "we message you from +91 …" headline.** The number is
 * environment-specific — it is the platform org's WABA, keyed by
 * `PEAKHOUR_PLATFORM_ORG_ID` — and **nothing exposes it to b2c**. Hard-coding
 * it would be the hard-coded-domains mistake in a different costume, wrong in
 * every environment but one. ⚠️And it would be wrong in production too, for
 * now: **before M3 and PR-2.3 Peakhour cannot send from that number at all**,
 * so copy promising messages from it would be describing something that cannot
 * happen. It belongs with 2.3, and it needs an api sibling to expose the sender
 * when it lands.
 *
 * ★**The "send yourself a test message" button.** It needs an approved UTILITY
 * template on the platform plane — a mongodb sibling that does not exist — plus
 * M3. Every send would return `NOT_DELIVERED`, for every merchant. **Shipping a
 * button that can only fail is worse than shipping none.**
 *
 * ── ✅★★AND WHAT §07 NOW DRAWS, WITH ONE ROW IT CANNOT ───────────────────
 *
 * PR-1.6b left the ledger out because *"the refusal event is a bare
 * `console.log` … so the masked number §07 draws has no source at all"*. ✅That
 * is paid: `plt_activity` (migration 282) is the collection, api#1195 the
 * writer, api#1197 the read. **The tab is no longer an empty room.**
 *
 * ⏸🚫★★EXCEPT FOR §07's FOURTH ROW, WHICH IS A STRANGER AND IS NEVER WRITTEN.
 * A number with no contact row anywhere resolves no org, and `recordActivity`
 * declines the write rather than create a document `by_org_recent` cannot find
 * and neither erase filter can remove. ★So that row is probing **Peakhour**,
 * not a merchant, and belongs on a platform-level surface that does not exist —
 * see `components/control-plane/activity-ledger.tsx` for what reaches this page
 * instead, and why the mask still matters.
 */
export default function WhatsAppSettingsPage() {
  // ⚠️★`useSearchParams` BAILS THE ROUTE OUT OF STATIC RENDERING WITHOUT A
  //  SUSPENSE BOUNDARY, and the fallback carries the header so hydration does
  //  not shift the page down. Same shape as `dashboard/ads`.
  return (
    <Suspense fallback={<PageShell width="narrow">{header()}</PageShell>}>
      <WhatsAppSettings />
    </Suspense>
  );
}

function header(platformNumber?: string | null) {
  return (
    <PageHeader
      title="Peakhour on WhatsApp"
      description={`Who at this business can tell Peakhour what to do, who hears about what, what Peakhour did, and your own conversation with it.${platformNumber ? ` It messages you from Peakhour's number, ${platformNumber}.` : ""}`}
      actions={
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/settings">
            <ArrowLeft className="size-4" aria-hidden />
            Settings
          </Link>
        </Button>
      }
    />
  );
}

function LoadingState() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading WhatsApp settings">
      <div className="h-24 rounded-lg bg-muted animate-pulse" />
      <div className="h-64 rounded-lg bg-muted animate-pulse" />
    </div>
  );
}

function WhatsAppSettings() {
  const { user, orgs, org, business } = useAuth();
  // ★THE ZONE THE LEDGER AND THE CONVERSATION SHOW TIMES IN is the BUSINESS's, never the browser's: they wait while it is read (a placeholder), say so with a retry when it could not be read, and ask the business to pick a zone when it holds none (never UTC and never the browser's zone; the same rule as useLocale).
  const zoneState = useWhenZoneState();
  const fallbackZone = zoneState.zone;
  const zoneGate =
    zoneState.status === "pending" ? (
      <div className="h-64 rounded-lg bg-muted animate-pulse" data-slot="zone-pending" />
    ) : zoneState.unset ? (
      <PickZonePrompt />
    ) : zoneState.status === "error" ? (
      <div role="alert" data-slot="zone-error" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
        <span>We could not read your business time zone, so times are not shown for now.</span>
        <button type="button" className="font-medium underline underline-offset-2" onClick={zoneState.retry}>
          Try again
        </button>
      </div>
    ) : null;
  const pathname = usePathname();
  const params = useSearchParams();

  // ★THE CANONICAL DERIVATION, the same lines the Team page uses. Role
  //  lives on `OrgSummary`, not on `AuthOrg`.
  const currentRole = orgs.find((o) => o._id === org?._id)?.role || "viewer";
  const isAdmin = currentRole === "admin" || currentRole === "owner";

  const domains = useNotificationDomains();
  const matrix = useRoutingMatrix();
  const contacts = useMerchantContacts();
  const people = useWhatsAppPeople();
  const members = useOrgMembers();

  // ★★ONLY `activity` AND `settings` SWITCH THE TAB; EVERYTHING ELSE IS THE
  //  CONVERSATION, the first tab. An unrecognised `?tab=` value is a typo, not
  //  another tab. See `whatsappTabFromParam`.
  const urlTab = whatsappTabFromParam(params.get(WHATSAPP_TAB_PARAM));

  // The shared sticky TabsStrip writes `?tab=` itself (the first tab drops the parameter) and the panel follows the address.
  const tab = urlTab;

  // ⚠️★★THE MATRIX NEEDS A BUSINESS AND THE REGISTRY DOES NOT — the api draws
  //  that line and this page keeps it. `plt_routing.businessId` is REQUIRED, so
  //  a matrix without one is not a smaller matrix, it is an unanswerable
  //  question; `cfg_notification_domains` is global and resolves either way.
  //  ★THE LEDGER IS ON THE MATRIX'S SIDE: `GET /activity` is
  //  `requireBusiness()` too, so both tabs wait for the same thing.
  if (!business?._id) {
    return (
      <PageShell width="narrow">
        {header(people.data?.platformNumber)}
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-base font-semibold">Choose a business first</h2>
            </CardTitle>
            <CardDescription>
              Numbers and routing belong to one business, so Peakhour knows
              which store an instruction is about.
            </CardDescription>
          </CardHeader>
        </Card>
      </PageShell>
    );
  }

  const isLoading =
    domains.isLoading ||
    matrix.isLoading ||
    contacts.isLoading ||
    members.isLoading;

  const error = domains.error || matrix.error || contacts.error || members.error;

  // ★THE SIGNED-IN USER'S OWN ID, from the session rather than inferred from
  //  the member list. It decides which pending row gets a code box: confirming
  //  a number is the contact's own action, and offering the box on a
  //  teammate's row would be offering a control that answers 403 every time.
  const currentUserId = user?._id ?? null;

  const owner = members.data?.find((m) => m.isOwner) ?? null;
  const ownerLabel = owner ? `the Owner, ${memberLabel(owner)}` : "the Owner";

  return (
    <PageShell width="narrow">
      {header(people.data?.platformNumber)}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="size-4" aria-hidden />
            <h2 className="text-base font-semibold">
              How Peakhour talks to you
            </h2>
          </CardTitle>
          <CardDescription>
            Reply to Peakhour in any language to approve work, ask questions or
            change a setting. <strong>Nothing you say here reaches your
            customers</strong> — this is between you and Peakhour.
          </CardDescription>
        </CardHeader>
      </Card>

      <TabsStrip
        pinnedTitle="Peakhour on WhatsApp"
        tabs={[
          { key: WHATSAPP_CONVERSATION_TAB, label: "Conversation" },
          { key: WHATSAPP_ACTIVITY_TAB, label: "Activity" },
          { key: WHATSAPP_SETTINGS_TAB, label: "Numbers & routing" },
        ]}
      />

      <div className="space-y-6">
        {tab === WHATSAPP_SETTINGS_TAB && (
        <div className="space-y-6">
          {isLoading && <LoadingState />}

          {!isLoading && error && (
            <div
              role="alert"
              className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive"
            >
              Could not load your WhatsApp settings. Reload the page to try again.
            </div>
          )}

          {!isLoading && !error && (
            <>
              <VerifiedNumbers
                contacts={contacts.data ?? []}
                members={members.data ?? []}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
              />
              <RoutingMatrix
                domains={domains.data ?? []}
                matrix={
                  matrix.data ?? { byDomain: [], byChannel: [], malformed: [] }
                }
                contacts={contacts.data ?? []}
                members={members.data ?? []}
                isAdmin={isAdmin}
                ownerLabel={ownerLabel}
              />
              {!isAdmin && (
                <p className="text-sm text-muted-foreground">
                  {/* ★AN EDITOR SEES THE WHOLE PAGE AND EDITS THEIR OWN
                      PREFERENCES. Registering a number and assigning a cell are
                      Owner/Admin; the language they read and the hours they will
                      not take a message are theirs. */}
                  Only Owners and Admins can register numbers or change who hears
                  about what. You can still set how Peakhour writes to your own
                  number.
                </p>
              )}
            </>
          )}
        </div>
        )}

        {tab === WHATSAPP_ACTIVITY_TAB && (
        <div>
          {/* ⚠️★★THE LEDGER DOES NOT WAIT ON THE OTHER TAB'S FOUR READS, and it
              must not: a matrix that 500s is not a reason to hide a record of
              refusals. ★It takes the domain REGISTRY because a row's group is a
              `cfg_notification_domains` key — the same reason `RoutingMatrix`
              takes it, and the same reason neither hard-codes the set. A
              registry that failed to load costs a display name, not the row. */}
          {zoneGate ?? (
            <ActivityLedger
              domains={domains.data ?? []}
              timeZonePreference={fallbackZone}
              isAdmin={isAdmin}
            />
          )}
        </div>
        )}

        {tab === WHATSAPP_CONVERSATION_TAB && (
        <div>
          {/* WA M6. Like the ledger, it does not wait on the settings tab's
              reads; it reads the contacts itself, only to say why it is empty. */}
          {zoneGate ?? (
            <ConversationThread
              timeZonePreference={fallbackZone}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              numbersHref={whatsappTabHref(pathname, params.toString(), WHATSAPP_SETTINGS_TAB)}
            />
          )}
        </div>
        )}
      </div>
    </PageShell>
  );
}
