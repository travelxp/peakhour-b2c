"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Check, Sparkles, Share2, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { fmtNum } from "@/lib/number-format";

/**
 * Launch-partner apply form. Applying lands a waitlist_signups row
 * (POST /v1/waitlist/signup). Ops approves in the CMS, which unlocks
 * magic-link sign-in.
 *
 * ONE required field (email) and ONE optional one — the free-text "what would
 * you love Peakhour to take off your plate?", which lands in the existing
 * `businessContext` column. Everything else we want about an early applicant
 * is derived, never asked:
 *
 *   • Product cohort — from `source`. A Shopify link means the Shopify
 *     app, a WordPress link means the WordPress plugin; the API derives it, so the applicant is
 *     never made to choose.
 *   • Country — from the Vercel edge geo header, resolved on the server page
 *     and passed in as a prop.
 *   • Business domain — already sitting in the work email for most applicants.
 *
 * That is the whole rule for this form: a field earns its place only if the
 * answer can't be derived AND it changes what we build. Adding a business/
 * website input or a country dropdown fails both halves.
 */
type SignupSource = "shopify" | "wordpress" | "direct";

/** Friendly product name for a known entry surface, for a light confirmation line. */
const SOURCE_PRODUCT: Partial<Record<SignupSource, string>> = {
  shopify: "Peakhour for Shopify",
  wordpress: "Peakhour Suite",
};

/** Mirrors waitlist_signups.businessContext (max 2048) — the API rejects more. */
const CONTEXT_MAX = 2048;

export function LaunchPartnerForm({
  source = "direct",
  /** ISO-3166 alpha-2 resolved from the edge geo header by the server page. */
  country,
}: {
  source?: SignupSource;
  country?: string;
}) {
  const [email, setEmail] = useState("");
  const [context, setContext] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    referralCode: string;
    foundingMember: boolean;
    position: number | null;
  } | null>(null);

  async function submit() {
    if (!email || !email.includes("@")) {
      toast.error("Please enter a valid email");
      return;
    }
    setSubmitting(true);
    try {
      // The textarea's maxLength already stops typing past the limit, but it
      // does NOT bound a programmatic paste in every browser — and trimming
      // whitespace can only shorten. Belt and braces so an over-long value
      // becomes a truncated application rather than a 400 from the API.
      const trimmedContext = context.trim().slice(0, CONTEXT_MAX);
      const body: Record<string, unknown> = {
        email,
        intent: "general",
        // Direct landing-page application (not an in-app feature gate).
        channel: "direct",
        // Entry surface — the API derives the product cohort from it, so the
        // applicant is never asked to choose between them.
        signupSource: source,
        // Optional; omitted entirely when blank so an untouched field doesn't
        // write an empty string into the qualitative dataset.
        ...(trimmedContext ? { businessContext: trimmedContext } : {}),
        // Derived, never asked. Absent in local dev and on any non-Vercel edge.
        ...(country ? { country } : {}),
      };

      const r = await api.post<{
        referralCode: string;
        foundingMember: boolean;
        position: number | null;
        idempotent?: boolean;
      }>("/v1/waitlist/signup", body);

      setSuccess({
        referralCode: r.referralCode,
        foundingMember: r.foundingMember,
        position: r.position,
      });
      toast.success(r.idempotent ? "You're already on the list" : "You're in");
    } catch (err) {
      toast.error((err as Error)?.message || "Could not submit — please retry");
    } finally {
      setSubmitting(false);
    }
  }

  function shareReferral() {
    if (!success) return;
    const base = typeof window !== "undefined" ? window.location.origin : "";
    // Random suffix defeats exact-URL caching on shares; non-security.
    const nonce = Math.random().toString(36).slice(2, 6);
    const url = `${base}/?ref=${success.referralCode}&n=${nonce}`;
    if (navigator.share) {
      navigator
        .share({
          title: "Peakhour — launch partner",
          text: "I just applied to the Peakhour launch program. Skip the line:",
          url,
        })
        .catch(() => {
          /* user dismissed */
        });
    } else {
      navigator.clipboard
        .writeText(url)
        .then(() => toast.success("Referral link copied"))
        .catch(() => toast.error("Could not copy — copy it manually below"));
    }
  }

  if (success) {
    return (
      <div className="kit-ok">
        <div className="kit-box">
          <p className="kit-strong">
            <Check aria-hidden width={16} height={16} /> You&apos;re on the launch list
          </p>
          <p className="kit-small">
            {success.position ? `Position #${fmtNum(success.position)}` : "Position will update on your next visit"}
          </p>
          {success.foundingMember ? (
            <p className="kit-small kit-strong">
              <Sparkles aria-hidden width={14} height={14} /> Founding Member — early-access perks locked in
            </p>
          ) : null}
        </div>

        <div className="kit-box">
          <p>
            We&apos;ve emailed a confirmation to <strong>{email}</strong>. When we approve your spot, we&apos;ll email your sign-in link — no
            password needed.
          </p>
        </div>

        <div className="kit-box">
          <p className="kit-strong">Skip 5 spots</p>
          <p className="kit-small">Invite a friend with your code; both of you move up the line.</p>
          <div className="kit-row">
            <code>{success.referralCode}</code>
            <button type="button" className="btn ln sm" onClick={shareReferral} aria-label="Share referral link">
              <Share2 aria-hidden width={14} height={14} />
              Share
            </button>
          </div>
        </div>
      </div>
    );
  }

  const productName = SOURCE_PRODUCT[source];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!submitting) submit();
      }}
      className="kit-form"
    >
      {/* The card's heading lives here, so it goes away with the form once the application is in. */}
      <div>
        <p className="kit-form-t">Become a Launch Partner</p>
        <p className="kit-small">Takes a minute. No card, no commitment.</p>
      </div>
      {productName ? (
        <p className="kit-small">
          You&apos;re applying for <strong className="kit-strong">{productName}</strong>.
        </p>
      ) : null}

      <div className="kit-field">
        <label htmlFor="lp-email">Work email</label>
        <input
          id="lp-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="kit-in"
        />
      </div>

      {/* The one optional field. Labelled as optional in the label itself (not
          only in a placeholder, which vanishes on focus and is invisible to a
          screen reader), and the submit button never depends on it — a blank
          answer costs the applicant nothing. */}
      <div className="kit-field">
        <label htmlFor="lp-context">
          What would you love Peakhour to take off your plate?
          <span className="kit-opt">Optional</span>
        </label>
        <textarea
          id="lp-context"
          rows={3}
          maxLength={CONTEXT_MAX}
          placeholder="One line is plenty — e.g. answering the same WhatsApp questions all day."
          value={context}
          onChange={(e) => setContext(e.target.value)}
          className="kit-in"
        />
      </div>

      <button type="submit" className="btn pk" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 aria-hidden width={16} height={16} className="kit-spin" />
            Applying…
          </>
        ) : (
          <>
            Become a Launch Partner
            <ArrowRight aria-hidden width={16} height={16} />
          </>
        )}
      </button>
      <p className="kit-small">
        We&apos;ll email a confirmation now, and your sign-in link when you&apos;re approved.
      </p>
    </form>
  );
}
