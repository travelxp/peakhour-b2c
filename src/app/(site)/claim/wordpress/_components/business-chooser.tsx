"use client";

/**
 * "Which business is this site for?" (L-4), as the owner approved it on 2026-12-26. It replaces choosing only an
 * account, which always joined that account's oldest business.
 *
 * ★THE API DECIDES. Each row's answer (may join, needs a yes, can't join, and why) is the one the claim enforces; this
 *  page shows it and sends the merchant's choice.
 * ★JOINING A BUSINESS ADDS NO CHARGE. Only a new business needs a plan, bought with the same dialog the Shopify claim
 *  uses; the page then comes back with `into=<the business bought>` and that business picked.
 */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Globe } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { FlowButton, FlowCard, FlowHead, FlowNotice, FlowPage, FlowSpinner, flowFacts, flowOption } from "@/components/marketing/flow/flow-kit";
import { AddBusinessDialog } from "@/components/upgrade/add-business-dialog";
import { boughtForStore, rememberBoughtForStore, sessionStore } from "@/lib/add-business";
import { claimWordpressBusiness, type ClaimBusiness, type ClaimCandidates } from "@/lib/api/wordpress-claim";
import { cn } from "@/lib/utils";
import { errCopy } from "./claim-copy";

/** The link itself is finished, or this session may not write at all: no other choice on this page would help. */
const DEAD_LINK = ["CLAIM_ALREADY_CLAIMED", "CLAIM_EXPIRED", "CLAIM_INVALID", "CLAIM_SITE_NOT_FOUND", "FORBIDDEN"];
/** The api's sentence says what to do; "open the link again" would not help. */
const OWN_WORDS = ["CLAIM_NEW_BUSINESS_UNAVAILABLE", "CLAIM_STORE_HAS_ORDERS", "CLAIM_STORE_SYNCING", "CLAIM_BUSY", "CLAIM_SITE_UNPROVEN", "RATE_LIMITED"];

const NEW = "new:";

const CHIP = {
  ok: "bg-[var(--daylight-ok-soft)] text-[var(--daylight-ok-ink)]",
  warn: "bg-[var(--daylight-warn-soft)] text-[var(--daylight-warn-ink)]",
  bad: "bg-[var(--daylight-bad-soft)] text-[var(--daylight-bad-ink)]",
} as const;

function Chip({ tone, children }: { tone: keyof typeof CHIP; children: ReactNode }) {
  return <span className={cn("rounded-full px-2.5 py-0.5 text-sm font-medium", CHIP[tone])}>{children}</span>;
}

function Option({
  selected,
  disabled,
  onPick,
  name,
  account,
  chip,
  text,
}: {
  selected: boolean;
  disabled?: boolean;
  onPick: () => void;
  name: string;
  /** Said only when the choices span more than one account. */
  account?: string;
  chip?: ReactNode;
  text: string;
}) {
  return (
    <li>
      <button type="button" aria-pressed={selected} disabled={disabled} onClick={onPick} className={flowOption(selected, disabled)}>
        <span className="flex flex-wrap items-center gap-2 font-semibold break-words">
          {name}
          {chip}
        </span>
        {account ? <span className="text-sm text-muted-foreground break-words">{account}</span> : null}
        <span className="text-sm text-muted-foreground">{text}</span>
      </button>
    </li>
  );
}

export function BusinessChooser({
  site,
  token,
  data,
  intoBusinessId,
  onDone,
  onDeadLink,
  onStale,
}: {
  site: string;
  token: string;
  data: ClaimCandidates;
  intoBusinessId: string;
  onDone: (businessName: string) => void;
  onDeadLink: (code: string, message: string, status?: number) => void;
  onStale: () => void;
}) {
  const { org, switchOrg } = useAuth();
  // Refusals the claim answers with change a row's answer; the choices themselves come from the read.
  const [rows, setRows] = useState<ClaimBusiness[]>(data.businesses ?? []);
  // The accounts that can take the site as a new business: the owner and admin ones.
  const [accounts, setAccounts] = useState(() => data.orgs.filter((o) => o.canAddBusiness !== undefined));
  const [picked, setPicked] = useState(() => {
    const bought = boughtForStore(sessionStore(), intoBusinessId, site, Date.now());
    // The api suggests nothing when nothing ties; a person with one business has nothing to compare it with.
    const first = bought ? intoBusinessId : (data.suggestedBusinessId ?? (rows.length === 1 ? rows[0]!.businessId : null));
    return rows.some((r) => r.businessId === first && r.attach !== "block") ? first! : "";
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ title?: string; body: string } | null>(null);
  const [buying, setBuying] = useState(false);
  const [opening, setOpening] = useState(false);

  const host = data.site.host || "This site";
  const row = rows.find((r) => r.businessId === picked);
  const account = accounts.find((o) => `${NEW}${o.orgId}` === picked);
  const isNew = !!account;
  const cantAdd = !!account && account.canAddBusiness === false;
  // A plan fixes only one of the refusals; the others come with the api's own sentence.
  const needsPlan = cantAdd && (account.addBusinessCode ?? "plan") === "plan";
  const needsYes = row?.attach === "confirm";
  const severalAccounts = new Set([...rows.map((r) => r.orgId), ...accounts.map((o) => o.orgId)]).size > 1;
  const noneCanJoin = rows.length > 0 && rows.every((r) => r.attach === "block");
  const only = rows.length === 1 && accounts.length <= 1 && !noneCanJoin;

  function pick(id: string) {
    setPicked(id);
    setNotice(null);
  }

  function setRow(businessId: string, patch: Partial<ClaimBusiness>) {
    setRows((all) => all.map((r) => (r.businessId === businessId ? { ...r, ...patch } : r)));
  }

  async function connect() {
    if (busy || (!row && !account) || cantAdd || row?.attach === "block") return;
    setBusy(true);
    setNotice(null);
    try {
      if (account) await claimWordpressBusiness(site, token, account.orgId, { newBusiness: true });
      else await claimWordpressBusiness(site, token, row!.orgId, { businessId: row!.businessId, ...(needsYes ? { confirmed: true } : {}) });
      onDone(account ? host : row!.name);
    } catch (e: unknown) {
      const { code = "", message = "The site didn't connect.", status, details } = e as {
        code?: string;
        message?: string;
        status?: number;
        details?: { reason?: unknown };
      };
      const reason = typeof details?.reason === "string" && details.reason ? details.reason : message;
      setBusy(false);
      if (DEAD_LINK.includes(code)) return onDeadLink(code, message, status);
      if (code === "CLAIM_BUSINESS_NOT_FOUND" || code === "CLAIM_CHOOSE_BUSINESS") return onStale();
      if (row && code === "INTEGRATION_NEEDS_CONFIRMATION") return setRow(row.businessId, { attach: "confirm", attachReason: reason });
      if (row && (code === "INTEGRATION_MISMATCH" || code === "CLAIM_ORG_HAS_SITE")) {
        setRow(row.businessId, { attach: "block", attachReason: reason });
        return setPicked("");
      }
      if (account && code === "CLAIM_BUSINESS_LIMIT") {
        return setAccounts((all) => all.map((o) => (o.orgId === account.orgId ? { ...o, canAddBusiness: false, addBusinessCode: "plan" } : o)));
      }
      if (OWN_WORDS.includes(code)) return setNotice({ body: message });
      setNotice(errCopy(code, message, { host, orgName: row?.orgName ?? account?.name ?? "", hasOtherAccounts: false, status }));
    }
  }

  // The purchase is the signed-in account's, so the account the site is going to is switched in first.
  async function seePlan() {
    if (!account || opening) return;
    setOpening(true);
    try {
      if (org?._id !== account.orgId) await switchOrg(account.orgId);
      setBuying(true);
    } catch {
      setNotice({ body: "We couldn't open that account. Please try again." });
    } finally {
      setOpening(false);
    }
  }

  const claimPath = `/claim/wordpress?site=${encodeURIComponent(site)}&t=${encodeURIComponent(token)}`;
  const label = isNew ? "Create the business and connect" : needsYes ? "It's the same business, connect it" : "Connect this site";
  const disabled = busy || (!row && !account) || cantAdd || row?.attach === "block";

  return (
    <FlowPage>
      <FlowCard>
        <FlowHead icon={Globe} title={only ? "Connect this site?" : "Which business is this site for?"}>
          <span className="break-words">{data.site.host}</span>
        </FlowHead>
        <div className="mt-5 space-y-4">
          <div className={cn(flowFacts, "break-words")}>
            <div>
              Signed in as <span className="font-medium text-foreground">{data.signedInEmail ?? "your account"}</span>
            </div>
            <div>
              Site: <span className="font-medium text-foreground">{host}</span>
            </div>
          </div>

          {noneCanJoin && (
            <FlowNotice tone="bad" role="alert">
              <p className="font-bold">This site can&apos;t join your businesses</p>
              <p className="mt-1">Create a business for it, or sign in with the account that runs it.</p>
            </FlowNotice>
          )}

          <ul className="space-y-2">
            {rows.map((r) => (
              <Option
                key={r.businessId}
                selected={picked === r.businessId}
                disabled={r.attach === "block"}
                onPick={() => pick(r.businessId)}
                name={r.name}
                account={severalAccounts ? r.orgName : undefined}
                chip={
                  r.attach === "block" ? (
                    <Chip tone="bad">Can&apos;t join</Chip>
                  ) : r.attach === "confirm" && (only || r.businessId === data.suggestedBusinessId) ? (
                    <Chip tone="warn">Not sure</Chip>
                  ) : r.attach === "allow" && only && r.match === "same" ? (
                    <Chip tone="ok">Same web address</Chip>
                  ) : r.attach === "allow" && r.businessId === data.suggestedBusinessId ? (
                    <Chip tone="ok">Best match</Chip>
                  ) : null
                }
                text={r.attachReason ?? "Articles, search results and visitors from this site join this business."}
              />
            ))}
            {accounts.map((o) => (
              <Option
                key={o.orgId}
                selected={picked === `${NEW}${o.orgId}`}
                onPick={() => pick(`${NEW}${o.orgId}`)}
                name="A new business for this site"
                account={severalAccounts ? o.name : undefined}
                text={
                  noneCanJoin
                    ? "Its own content, customers and plan."
                    : only
                      ? "Choose this if it is a different brand."
                      : "Choose this if it is a different brand. It gets its own content, customers and plan."
                }
              />
            ))}
          </ul>

          {needsYes && (
            <FlowNotice tone="warn" role="status">
              <p className="font-bold">Is it the same business?</p>
              <p className="mt-1">
                We couldn&apos;t tell from the site alone. If you connect it, its articles and visitors will count for this business.
              </p>
            </FlowNotice>
          )}

          {needsPlan && (
            <FlowNotice tone="warn" role="status">
              {/* "one business" is only true of an account that has one. */}
              {rows.filter((r) => r.orgId === account.orgId).length === 1 && <p className="font-bold">Your plan covers one business</p>}
              <p className="mt-1 break-words">{host} needs its own Peakhour Suite plan as a new business.</p>
              <FlowButton variant="ghost" inline className="mt-3" onClick={() => void seePlan()} disabled={opening}>
                See the plan
              </FlowButton>
            </FlowNotice>
          )}

          {cantAdd && !needsPlan && account.addBusinessReason && (
            <FlowNotice tone="warn" role="status">
              <p className="break-words">{account.addBusinessReason}</p>
            </FlowNotice>
          )}

          {notice && (
            <FlowNotice tone="bad" role="alert">
              {notice.title ? <p className="font-bold">{notice.title}</p> : null}
              <p className={notice.title ? "mt-1" : undefined}>{notice.body}</p>
            </FlowNotice>
          )}

          {busy ? (
            <div role="status" className="flex min-h-11 items-center gap-2.5 text-sm text-muted-foreground">
              <FlowSpinner />
              Connecting…
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <FlowButton onClick={() => void connect()} disabled={disabled} inline={noneCanJoin}>
                {label}
              </FlowButton>
              {noneCanJoin && (
                <FlowButton asChild variant="ghost" inline>
                  <Link href="/dashboard">Go to dashboard</Link>
                </FlowButton>
              )}
            </div>
          )}

          {!isNew && !noneCanJoin && (
            <p className="text-sm text-muted-foreground">
              Joining a business you already pay for adds no charge.{only ? "" : " You can move the site later."}
            </p>
          )}
        </div>

        <AddBusinessDialog
          open={buying}
          onOpenChange={setBuying}
          defaultName={data.site.host}
          nextFor={(businessId) => `${claimPath}&into=${encodeURIComponent(businessId)}`}
          onPaymentOpened={(businessId) => {
            if (businessId) rememberBoughtForStore(sessionStore(), businessId, site, Date.now());
          }}
        />
      </FlowCard>
    </FlowPage>
  );
}
