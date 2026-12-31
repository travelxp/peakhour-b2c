"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plug } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { FlowButton, FlowCard, FlowHead, FlowNotice, FlowPage, FlowSpinner, flowFacts, flowLink } from "@/components/marketing/flow/flow-kit";
import { approveWordpressMove, lookupWordpressMove, rejectWordpressMove, type MoveMade, type MoveRequest, type MoveView } from "@/lib/api/wordpress-move";
import { ticketHref } from "@/lib/support/about";
import { HOME_ROUTE } from "@/lib/nav-home";
import { dayIn, lastDayToMoveBack, momentIn, momentWithZone, timeOf } from "./move-words";

/**
 * /reconnect/wordpress?site=<id>&move=1: "Site moved", as drawn (approved 2026-12-27). The code first; only then the addresses.
 * ★THE API DECIDES EVERY RULE: this page shows its answer. Nothing is changed until the confirm button is pressed.
 */

type Screen =
  | { kind: "code"; note?: CodeNote }
  | { kind: "ask"; view: MoveView }
  | { kind: "done"; view: MoveView; moveBackUntil?: string }
  | { kind: "stop"; code: string; message: string; request: MoveRequest | null; details: Record<string, unknown>; pressed: Press | null }
  /** The press was sent and no answer came back: only sending it again tells. */
  | { kind: "unknown"; pressed: Press }
  | { kind: "signin" }
  | { kind: "cancelled"; request: MoveRequest }
  | { kind: "role" }
  | { kind: "load" };

type CodeNote = { title: string; body: string };
/** A press that changes something, kept so "Try again" can send the very same one. */
type Press = { what: "approve"; view: MoveView } | { what: "reject"; request: MoveRequest };

const TITLE = "Enter the code from WordPress";
const SUB = "WordPress shows a code when you move your site, or move it back.";
const HELP = ticketHref("wp-moved");

const Ticket = ({ children = "Raise a ticket" }: { children?: ReactNode }) => (
  <Link href={HELP} target="_blank" rel="noopener noreferrer" className={flowLink}>
    {children}
  </Link>
);

/** What a code the api would not take says, above the box to type the next one. */
function codeNote(code: string, details: Record<string, unknown>): CodeNote | null {
  switch (code) {
    case "MOVE_CODE_WRONG": {
      const left = typeof details.triesLeft === "number" ? ` You have ${details.triesLeft} ${details.triesLeft === 1 ? "try" : "tries"} left.` : "";
      return { title: "That code doesn't match", body: `Check the code in WordPress and try again. Check that you are signed in to the account that owns the site.${left}` };
    }
    case "MOVE_CODE_TOO_MANY":
      return { title: "Too many wrong codes", body: "Nothing was changed. Wait a few minutes, then press \"Get a new code\" in WordPress and enter that one." };
    case "MOVE_CODE_EXPIRED":
      return { title: "This code has expired or was used", body: "A code works once, for 15 minutes. In WordPress, press \"Get a new code\", then enter it here." };
    case "MOVE_CODE_REPLACED":
      return { title: "This code is for another request", body: "Somebody started a newer request in WordPress. Nothing was changed. Enter the newest code." };
    default:
      return null;
  }
}

function requestIn(details: Record<string, unknown>): MoveRequest | null {
  const { requestId, from, to, back } = details;
  if (typeof requestId !== "string" || typeof from !== "string" || typeof to !== "string") return null;
  return { requestId, from, to, back: !!back, movedAt: details.movedAt as string | undefined, timeZone: details.timeZone as string | undefined };
}

export function WordpressMove() {
  const params = useSearchParams();
  const site = params.get("site") ?? "";
  const { user, business, businesses, isAuthenticated, isLoading } = useAuth();
  const [answered, setScreen] = useState<Screen>({ kind: "code" });
  const [lookedIn, setLookedIn] = useState<string>();
  // ★A request belongs to the business it was looked up in. After a switch (another tab) a press would be answered by the other
  //  business, and "Your site was not moved" would be said of a request still open. So: the code again, with what was typed.
  const elsewhere = lookedIn !== business?._id && (answered.kind === "ask" || answered.kind === "stop" || answered.kind === "unknown");
  const screen: Screen = elsewhere ? { kind: "code" } : answered;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticked, setTicked] = useState(false);

  // Each new step is announced and keyboard users start at its top. Not on arrival.
  const heading = useRef<HTMLHeadingElement>(null);
  const arrived = useRef(answered);
  useEffect(() => {
    if (answered !== arrived.current || elsewhere) heading.current?.focus();
  }, [answered, elsewhere]);

  const short = code.replace(/[^a-z0-9]/gi, "").length < 8;

  function show(next: Screen) {
    setTicked(false);
    setScreen(next);
  }

  /** `pressed`: the press that changes something, when this answers one. */
  function refused(e: unknown, pressed: Press | null) {
    const known = pressed ? (pressed.what === "approve" ? pressed.view : pressed.request) : null;
    const err = e as { code?: string; message?: string; status?: number; details?: unknown };
    const details = (err.details && typeof err.details === "object" ? err.details : {}) as Record<string, unknown>;
    const note = codeNote(err.code ?? "", details);
    if (note) return show({ kind: "code", note });
    if (err.status === 401) return show({ kind: "signin" });
    if (err.status === 403) return show({ kind: "role" });
    // A limit met by a press sent again says nothing of the first one, whose answer was lost.
    if (err.status === 429) return show(pressed ? { kind: "unknown", pressed } : { kind: "code", note: { title: "Too many attempts", body: "Nothing was changed. Wait a few minutes, then try again." } });
    // No answer, or a server fault: nothing is known, so nothing is claimed about the request.
    if (!err.status || err.status >= 500 || !err.code) return show(pressed ? { kind: "unknown", pressed } : { kind: "load" });
    show({ kind: "stop", code: err.code, message: err.message ?? "", request: requestIn(details) ?? known, details, pressed });
  }

  async function look() {
    if (short || busy) return;
    setBusy(true);
    setLookedIn(business?._id);
    try {
      show({ kind: "ask", view: await lookupWordpressMove(code.trim()) });
    } catch (e) {
      refused(e, null);
    } finally {
      setBusy(false);
    }
  }

  /** The drawn "Site moved" state, from the api's answer over what the page knew of the request. */
  function movedTo(made: MoveMade, r: MoveRequest) {
    const known = r as Partial<MoveView>;
    show({ kind: "done", view: { ...r, check: null, businessName: null, shopify: known.shopify, store: made.store ?? known.store, storeReady: made.storeReady, back: made.back ?? r.back, from: made.from ?? r.from, to: made.to ?? r.to }, moveBackUntil: made.moveBackUntil });
  }

  async function confirm(view: MoveView) {
    if (busy) return;
    setBusy(true);
    try {
      movedTo(await approveWordpressMove({ requestId: view.requestId, code: code.trim(), to: view.to, ...(view.check === "unchecked" ? { confirmUnchecked: true } : {}) }), view);
    } catch (e) {
      // The old address stopped answering clearly since the page was drawn: ask for the tick.
      if ((e as { code?: string }).code === "MOVE_UNCHECKED") show({ kind: "ask", view: { ...view, check: "unchecked" } });
      else refused(e, { what: "approve", view });
    } finally {
      setBusy(false);
    }
  }

  async function cancel(request: MoveRequest) {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await rejectWordpressMove({ requestId: request.requestId, code: code.trim(), to: request.to });
      if ("moved" in answer) movedTo(answer, request);
      else show({ kind: "cancelled", request });
    } catch (e) {
      // Replaced or gone, and the api would have said so had it been made: this request moves nothing.
      if ((e as { code?: string }).code === "MOVE_CODE_REPLACED") show({ kind: "cancelled", request });
      else refused(e, { what: "reject", request });
    } finally {
      setBusy(false);
    }
  }

  const again = (pressed: Press) => void (pressed.what === "approve" ? confirm(pressed.view) : cancel(pressed.request));

  const frame = (title: string, sub: ReactNode, body: ReactNode) => (
    <FlowPage helpHref={HELP}>
      <FlowCard>
        <FlowHead icon={Plug} title={title} headingRef={heading} tabIndex={-1}>
          {sub}
        </FlowHead>
        <div className="mt-5 space-y-4 [overflow-wrap:anywhere]">{body}</div>
      </FlowCard>
    </FlowPage>
  );
  const dash = (
    <FlowButton asChild variant="ghost">
      <Link href={HOME_ROUTE}>Go to dashboard</Link>
    </FlowButton>
  );
  const note = (tone: "bad" | "warn" | "ok" | "info", title: string, text: ReactNode) => (
    <FlowNotice tone={tone} role={tone === "bad" ? "alert" : "status"}>
      <p className="font-bold">{title}</p>
      <p className="mt-1">{text}</p>
    </FlowNotice>
  );
  const facts = (business?: string | null) => (
    <div className={flowFacts}>
      <div>
        Signed in as <span className="font-medium text-foreground">{user?.email ?? "your account"}</span>
      </div>
      {business ? (
        <div>
          Business: <span className="font-medium text-foreground">{business}</span>
        </div>
      ) : null}
    </div>
  );
  const addresses = (r: MoveRequest) => (
    <dl className="space-y-3 rounded-2xl border p-3.5 text-sm">
      <div>
        <dt className="text-muted-foreground">{r.back ? "Address in use now" : "Old address"}</dt>
        <dd className="text-base font-bold">{r.from}</dd>
      </div>
      <div className="rounded-xl border-2 border-brand bg-brand-soft p-2.5">
        <dt className="font-bold text-brand-ink">{r.back ? "Move back to" : "New address"}</dt>
        <dd className="text-base font-extrabold sm:text-lg">{r.to}</dd>
      </div>
    </dl>
  );
  const list = (heading: string, items: (ReactNode | false)[], ordered = false) => {
    const Tag = ordered ? "ol" : "ul";
    return (
      <div>
        <h2 className="text-sm font-bold">{heading}</h2>
        <Tag className={`mt-1.5 space-y-1 ps-5 text-sm text-muted-foreground ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.filter(Boolean).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </Tag>
      </div>
    );
  };
  const para = (children: ReactNode) => <p className="text-sm text-muted-foreground">{children}</p>;

  if (isLoading) {
    return frame(TITLE, SUB, (
      <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <FlowSpinner />
        Loading…
      </div>
    ));
  }

  if (!isAuthenticated || screen.kind === "signin") {
    const next = `/reconnect/wordpress?site=${encodeURIComponent(site)}&move=1`;
    return frame("Sign in to continue", "You need your Peakhour account for this step.", (
      <>
        {para("After you sign in, enter the code WordPress shows you.")}
        <FlowButton asChild>
          <Link href={`/auth?next=${encodeURIComponent(next)}`}>Sign in</Link>
        </FlowButton>
      </>
    ));
  }

  if (screen.kind === "code") {
    return frame(TITLE, SUB, (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        {screen.note && note("bad", screen.note.title, screen.note.body)}
        {facts(business?.name)}
        {business?.name && businesses.length > 1 ? para(<>You are working in <b className="text-foreground">{business.name}</b>. If this site belongs to another business, switch to that business first.</>) : null}
        <div className="space-y-2">
          <label htmlFor="move-code" className="text-sm font-bold">
            Code from WordPress
          </label>
          <Input
            id="move-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="e.g. AB3K-77QX"
            autoComplete="off"
            spellCheck={false}
            maxLength={12}
            aria-invalid={screen.note ? true : undefined}
            aria-describedby="move-code-help"
            className="h-12 rounded-xl bg-card text-base uppercase tracking-widest placeholder:normal-case"
            disabled={busy}
          />
          <p id="move-code-help" className="text-sm text-muted-foreground">
            8 characters, on the Peakhour page in WordPress. If you didn&apos;t ask for this, don&apos;t enter any code.
          </p>
        </div>
        <FlowButton type="submit" disabled={short || busy}>
          {busy ? <FlowSpinner onBrand className="size-4" /> : null}
          Continue
        </FlowButton>
      </form>
    ));
  }

  if (screen.kind === "role") {
    return frame(TITLE, "Only an owner or admin can answer.", (
      <>
        {note("bad", "You can't confirm this", "You can view this account but not change it. Ask an owner or admin to enter the code.")}
        {dash}
      </>
    ));
  }

  if (screen.kind === "load") {
    return frame(TITLE, "We need to read the request first.", (
      <>
        {note("bad", "We couldn't load this request", "Check your internet connection, then try again.")}
        <FlowButton onClick={() => show({ kind: "code" })}>Try again</FlowButton>
      </>
    ));
  }

  if (screen.kind === "unknown") {
    const { pressed } = screen;
    const r = pressed.what === "approve" ? pressed.view : pressed.request;
    return frame(r.back ? "Move back to your earlier address?" : "Move your site to a new address?", null, (
      <>
        {note("warn", "We couldn't tell whether your site moved", "Try again to check.")}
        {addresses(r)}
        <FlowButton onClick={() => again(pressed)} disabled={busy}>
          {busy ? <FlowSpinner onBrand className="size-4" /> : null}
          Try again
        </FlowButton>
      </>
    ));
  }

  if (screen.kind === "cancelled") {
    const { request: r } = screen;
    const movedAt = timeOf(r.movedAt);
    return frame(r.back ? "Your site was not moved back" : "Your site was not moved", "Nothing was changed.", (
      <>
        {note("info", `Peakhour still uses ${r.from}`, r.back
          ? movedAt ? `You can still move back until ${lastDayToMoveBack(movedAt, r.timeZone)}.` : "Nothing was changed."
          : `Nothing is sent from ${r.to}. To use Peakhour there too, connect it as its own site from its WordPress admin.`)}
        {dash}
      </>
    ));
  }

  if (screen.kind === "done") {
    const v = screen.view;
    // ★Only the api's own date, which counts from the move itself. It sends none once that has passed (a move answered as
    // already made): a date counted from today would offer a way back that is closed.
    const until = screen.moveBackUntil ? dayIn(new Date(screen.moveBackUntil), v.timeZone) : null;
    return frame(v.back ? "Your site moved back" : "Your site moved", `Peakhour now uses ${v.to}.`, (
      <>
        {note("ok", `Peakhour now uses ${v.to}`, `Peakhour is reading your posts${v.store ? " and products" : ""} again.${v.shopify ? " Your Shopify store is not affected." : ""}`)}
        {list("What to do now", [
          // ★The store gets its new key in WordPress: nothing on this page can give it one.
          v.store && !v.storeReady && `Open Peakhour in WordPress at ${v.to} and press "Check now". Your store finishes there. Until then, orders are not read.`,
          v.back ? "Check that Google Search Console is connected for this address." : "Connect Google Search Console again, for the new address.",
          v.back ? `Redirect ${v.from} here, so links shared since the move still open.` : "Redirect the old address to the new one, so links already shared still open.",
        ])}
        {v.back
          ? para(<><b className="text-foreground">You can move back only once.</b> To use {v.from} again, <Ticket>raise a ticket</Ticket>.</>)
          : until && para(<><b className="text-foreground">Changed your mind?</b> You can move back until {until}, while the old site can still run. Remove any redirect first. Then open Peakhour in WordPress at {v.from} and press &quot;Move back here&quot;.</>)}
        {dash}
      </>
    ));
  }

  if (screen.kind === "stop") {
    const { code: why, message, request: r, details, pressed } = screen;
    // The api's own sentence, without its closing "raise a ticket": the link says that once.
    const said = message.replace(/[,.]?\s*(or\s+)?raise a ticket\.?\s*$/i, "").replace(/\.?$/, ".");
    const moving = r?.back ? "Move back to your earlier address?" : "Move your site to a new address?";
    // Busy, or nobody told yet, at the approval: the same approval again. It is answered "moved" if it has been made meanwhile.
    const sameAgain = pressed?.what === "approve" && (why === "MOVE_BUSY" || why === "MOVE_NOT_TOLD") ? pressed : null;
    const retry = (
      <FlowButton onClick={() => { if (sameAgain) return again(sameAgain); show({ kind: "code" }); void look(); }} disabled={busy}>
        Try again
      </FlowButton>
    );
    const stopButton = r ? (
      <FlowButton variant="ghost" onClick={() => void cancel(r)} disabled={busy}>
        {r.back ? `Keep ${r.from}` : "Cancel"}
      </FlowButton>
    ) : (
      dash
    );
    const stop = (tone: "bad" | "warn", title: string, text: ReactNode, more?: ReactNode, buttons?: ReactNode, sub: ReactNode = "Nothing was changed.") =>
      frame(moving, sub, (
        <>
          {note(tone, title, text)}
          {more}
          {buttons ?? <div className="grid gap-3">{retry}{stopButton}</div>}
        </>
      ));
    const ticket = (title: string, text: string) => stop("bad", title, <>{text} <Ticket /> and we&apos;ll help you.</>, r ? addresses(r) : null, dash);
    const old = r?.from ?? "Your old address";
    const to = r?.to ?? "the new address";

    switch (why) {
      case "MOVE_OLD_STILL_LIVE":
        return stop("bad", "Your old site is still live", `${old} still works as your site, so we can't move it.`, (
          <>
            {list("What to do", [`Turn off the old site, or redirect it to ${to}.`, "Then press Try again. If the code has expired, get a new one in WordPress."], true)}
            {para(`Is ${to} a test site or a copy? Then it has not moved. Press Cancel.`)}
          </>
        ));
      case "MOVE_OLD_SEEN": {
        const zone = (details.timeZone as string | undefined) ?? r?.timeZone;
        const seen = timeOf(details.seenAt);
        const after = timeOf(details.retryAfter);
        return stop("bad", "Your old site was in touch lately", `A different server contacted Peakhour as this site${seen ? ` on ${momentWithZone(seen, zone)}` : " in the last 3 days"}.`, (
          <>
            {r && addresses(r)}
            {list("What to do", [
              `To move now: set a permanent redirect (301 or 308) from ${old} to exactly ${to}. Then start again in WordPress.`,
              `Or turn off the old site, and start again after ${after ? momentIn(after, zone) : "3 days"}.`,
            ])}
            {para("We wait 3 days after the last contact, to protect a live site from being taken over by a copy.")}
          </>
        ), dash);
      }
      case "MOVE_WAIT": {
        const minutes = typeof details.minutes === "number" ? details.minutes : 3;
        return stop("warn", "We check the old address twice", `${old} looks turned off. Try again in ${minutes} minute${minutes === 1 ? "" : "s"} and we check once more.`, (
          <>
            {r && addresses(r)}
            {para("This keeps a short outage from looking like a move.")}
          </>
        ));
      }
      case "MOVE_BUSY":
        return stop("warn", "This site is busy right now", "Peakhour is connecting it or reading it. Try again in a moment.");
      case "MOVE_NEW_UNCHECKED":
        return stop("bad", "We couldn't check the new address", <>{r?.to ?? "The new address"} did not answer. Check that it opens in your browser, then try again. Still not working? <Ticket />.</>);
      case "MOVE_BACK_UNPROVEN":
        return stop("bad", "We couldn't find your earlier site", <>{r?.to ?? "Your earlier address"} did not answer as your earlier site. It must be running, with Peakhour still installed. Can&apos;t bring it back? <Ticket />.</>);
      case "MOVE_BACK_GONE": {
        const movedAt = timeOf(r?.movedAt ?? details.movedAt);
        return ticket("The 30 days are over", movedAt ? `You could move back until ${lastDayToMoveBack(movedAt, r?.timeZone)}.` : "This move can't be undone here.");
      }
      case "MOVE_NOT_TOLD":
        return stop("warn", "Your site can't move yet", <>{said} Still not working? <Ticket />.</>, r ? addresses(r) : null);
      case "MOVE_ADDRESS_TAKEN":
        return ticket("This address can't be used here", `${r?.to ?? "The new address"} is already connected to Peakhour in another account.`);
      case "MOVE_ADDRESS_OWN_RECORD":
        return ticket("Your account already has this address", `${r?.to ?? "The new address"} is already saved as a separate site.`);
      case "MOVE_STORE_TAKEN":
        return ticket("This address already has a store", `Peakhour already has a store at ${to}.`);
      case "MOVE_STORE_THERE":
        return ticket("Your store is already connected there", `${r?.to ?? "The new address"} already has its own connection for this store.`);
      case "MOVE_TWO_STORES":
        return ticket("This site has two stores linked", "We can't tell which one should move.");
      default:
        // No drawn screen for this answer: the api's own words, and the way to a person.
        return stop("bad", "Your site can't move yet", <>{said} <Ticket />.</>, r ? addresses(r) : null, stopButton);
    }
  }

  const v = screen.view;
  const movedAt = timeOf(v.movedAt);
  const unchecked = v.check === "unchecked";
  const needsTick = unchecked || v.back;
  const tick = (label: ReactNode) => (
    <label className="flex min-h-11 items-start gap-2.5 text-sm">
      <Checkbox className="mt-0.5 size-5" checked={ticked} onCheckedChange={(c) => setTicked(c === true)} disabled={busy} />
      <span>{label}</span>
    </label>
  );
  const go = (label: string) => (
    <FlowButton onClick={() => void confirm(v)} disabled={busy || (needsTick && !ticked)}>
      {busy ? (
        <>
          <FlowSpinner onBrand className="size-4" />
          Saving…
        </>
      ) : (
        label
      )}
    </FlowButton>
  );
  const keep = (
    <FlowButton variant="ghost" onClick={() => void cancel(v)} disabled={busy}>
      {v.back ? `Keep ${v.from}` : "Cancel"}
    </FlowButton>
  );

  if (unchecked) {
    return frame("We couldn't check your old address", "Nothing has moved yet. Please check both addresses yourself.", (
      <>
        {note("warn", "We can't tell a move from a copy", `${v.from} gave no clear answer. If your site still runs there and you move, Peakhour stops getting its ${v.store ? "posts, products and orders" : "posts and enquiries"}.`)}
        {addresses(v)}
        {tick(<>I checked both. My site now runs at <b>{v.to}</b> and no longer runs at <b>{v.from}</b>.</>)}
        <div className="grid gap-3">
          {go(`Move to ${v.to}`)}
          <FlowButton variant="ghost" onClick={() => void look()} disabled={busy}>
            Check again
          </FlowButton>
          {keep}
        </div>
      </>
    ));
  }

  return frame(
    v.back ? "Move back to your earlier address?" : "Move your site to a new address?",
    !v.back ? "Check both addresses before you confirm." : movedAt ? `You moved on ${dayIn(movedAt, v.timeZone)}. You can move back until ${lastDayToMoveBack(movedAt, v.timeZone)}.` : "Check both addresses before you confirm.",
    <>
      {v.back && note("warn", "Your current address is live", `${v.from} stops working with Peakhour, and ${v.to} takes over.`)}
      {facts(v.businessName)}
      {addresses(v)}
      {list("What happens", [
        `Peakhour uses ${v.back ? "your earlier" : "the new"} address.`,
        "Your posts, settings, plan and Peaks stay.",
        v.store && "Orders and products follow your store.",
        v.shopify && "Your Shopify store is not affected.",
        !v.back && "The site at the old address stops working with Peakhour.",
        !v.back && "You can move back for 30 days.",
      ])}
      {v.back
        ? list("What does not change by itself", [
            "Google Search Console. Check that it is connected for this address.",
            `Links ${v.store ? "sent to shoppers" : "shared"} since the move. They still use ${v.from}.`,
            "Links in ideas, drafts, ads, redirects and saved knowledge from since the move.",
          ])
        : list("What stays on the old address", [
            "Google Search Console. Connect it again for the new address.",
            v.store ? "Links already sent to shoppers. Redirect the old address so they still open." : "Links already shared. Redirect the old address so they still open.",
            v.store ? "Your site map and product links, until Peakhour has read them again." : "Your site map, until Peakhour has read it again.",
            "Links in ideas, drafts, ads, redirects and saved knowledge from before the move.",
            !v.shopify && "The website address in your business settings. Change it yourself.",
          ])}
      {v.back ? tick(<>I want <b>{v.from}</b> to stop working with Peakhour.</>) : para(`Is ${v.to} a test site or a copy? Press Cancel.`)}
      <div className="grid gap-3">
        {go(v.back ? `Move back to ${v.to}` : `Move to ${v.to}`)}
        {keep}
      </div>
    </>,
  );
}
