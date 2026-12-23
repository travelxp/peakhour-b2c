"use client";

import { useRoleNote } from "@/hooks/use-role-abilities";
import { useState } from "react";
import { toast } from "sonner";
import { Sparkles, Mail, Loader2, Check, Share2 } from "lucide-react";
import { api } from "@/lib/api";
import { onePress } from "@/lib/one-press";
import { useAuth } from "@/providers/auth-provider";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CheckoutResult } from "@/components/upgrade/payment-modal";
import { PaymentModal } from "@/components/upgrade/payment-modal-lazy";
import { fmtNum } from "@/lib/number-format";

/**
 * UpgradeDrawer — reusable Sheet that opens on any plan-gated
 * interaction. Operates in two modes (a third "limit-reached" mode
 * for fair-use 429s lives in a separate component).
 *
 *   waitlist  — v1 GA default. No prices shown. Captures email +
 *               business context for the Peakhour Suite waiting list.
 *               Founding-member badge up to the cap ops set on the CMS
 *               Platform stage page (`cfg_platform_stage.foundingMemberCap`,
 *               shared with the WordPress founding-interest signup; the api
 *               decides, api#1551). Unset or 0 is no cap: every signup is a
 *               founding member.
 *   checkout  — flips on once public pricing GA-s. Plan card +
 *               Stripe/Razorpay/PayU handoff.
 *
 * The two modes share the same Sheet chrome, animated header, and
 * telemetry tags so flipping `mode` is one config change at the call
 * site (eventually a remote-config flag).
 *
 * Props pass `featureKey` so the body copy + waitlist signup know
 * what triggered the drawer; that string is the single best dataset
 * we'll have for pricing decisions later.
 */
type UpgradeDrawerMode = "waitlist" | "checkout";

export interface UpgradeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** cfg_features.key the user clicked into. */
  featureKey?: string;
  /** Display name of the locked feature, for the headline. */
  featureName?: string;
  /** One-line value prop shown under the headline. */
  featureTagline?: string;
  /** Drawer mode. Defaults to "waitlist" — the v1 production posture. */
  mode?: UpgradeDrawerMode;
  /** In checkout mode, the cfg_plans tier key to subscribe to
   *  (e.g. "commerce_assistant.paid"). Required for the checkout CTA. */
  tier?: string;
  /** Optional intent override; defaults derived from featureKey/addonKey. */
  intent?: "plan_upgrade" | "addon" | "integration" | "general";
  addonKey?: string;
  integrationKey?: string;
}

/**
 * Client-side random suffix used in the success card's share URL —
 * defeats exact-URL caching on retweets. Non-security; Math.random
 * is fine.
 */
function clientNonce(): string {
  return Math.random().toString(36).slice(2, 6);
}

/**
 * Pick the right `intent` for a waitlist signup based on which key
 * the caller passed. Documents the precedence so callers passing
 * BOTH addonKey AND featureKey (legitimate — an add-on unlocks a
 * feature) know they'll be bucketed by add-on (the more specific of
 * the two for analytics). Override via the explicit `intent` prop
 * when the default is wrong.
 */
function inferIntent(args: {
  addonKey?: string;
  integrationKey?: string;
  featureKey?: string;
}): "plan_upgrade" | "addon" | "integration" | "general" {
  if (args.addonKey) return "addon";
  if (args.integrationKey) return "integration";
  if (args.featureKey) return "plan_upgrade";
  return "general";
}

export function UpgradeDrawer(props: UpgradeDrawerProps) {
  const {
    open,
    onOpenChange,
    featureKey,
    featureName,
    featureTagline,
    mode = "waitlist",
    tier,
    intent,
    addonKey,
    integrationKey,
  } = props;
  const { user } = useAuth();
  const roleNote = useRoleNote("manage", "buy a plan");

  // Local form state — kept inside the drawer so closing-and-reopening
  // resets the form. Authenticated callers see their email auto-filled.
  const [email, setEmail] = useState(user?.email ?? "");
  const [businessContext, setBusinessContext] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // ★ONE PRESS (owner answer 4): lib/one-press.ts, for as long as the POST
  //  is in flight. While a payment payload is open the button is disabled
  //  and the handler refuses by STATE (`checkoutResult`): a Razorpay or PayU
  //  overlay shows nothing while its script loads (review R1 and R2).
  const [press] = useState(onePress);
  // When checkout mints a gateway payload, this opens the on-site PaymentModal.
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null);
  const [success, setSuccess] = useState<{
    referralCode: string;
    foundingMember: boolean;
    position: number | null;
  } | null>(null);

  // Reset state when drawer closes — useEffect would also work but
  // open/close gives a more deterministic UX.
  function reset() {
    setEmail(user?.email ?? "");
    setBusinessContext("");
    setSuccess(null);
    setSubmitting(false);
    setCheckoutResult(null); // dismiss any open payment overlay with the drawer
  }

  function handleClose(next: boolean) {
    onOpenChange(next);
    if (!next) {
      // Reset form once the Sheet's close animation has finished
      // (Radix's default close transition is ~300ms in this build).
      // Resetting earlier would visibly clear the form while the
      // drawer is still fading out.
      setTimeout(reset, 350);
    }
  }

  async function submitWaitlist() {
    if (!email || !email.includes("@")) {
      toast.error("Please enter a valid email");
      return;
    }
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        email,
        intent: intent ?? inferIntent({ addonKey, integrationKey, featureKey }),
      };
      if (featureKey) body.featureKey = featureKey;
      if (addonKey) body.addonKey = addonKey;
      if (integrationKey) body.integrationKey = integrationKey;
      if (businessContext) body.businessContext = businessContext;

      const r = await api.post<{
        _id: string;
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
      if (r.idempotent) {
        toast.success("You're already on the waitlist");
      } else {
        toast.success("You're in");
      }
    } catch (err) {
      toast.error((err as Error)?.message || "Could not join the waitlist");
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Checkout mode: ask the API to mint a hosted gateway checkout
   * (Stripe/Razorpay, chosen server-side by the tier's pricing) and redirect
   * the browser to it. Errors are surfaced friendly (the API maps raw gateway
   * errors to a generic message; billing-not-configured returns 503).
   */
  async function submitCheckout() {
    // ★ONE PRESS (owner answer 4): a second click in the same frame, before
    //  the disabled button renders, is ignored; the api refuses a concurrent
    //  checkout too (409 CHECKOUT_IN_PROGRESS).
    if (!tier || checkoutResult || !press.take()) return;
    setSubmitting(true);
    try {
      const r = await api.post<CheckoutResult>("/v1/billing/checkout", { tier });
      if (r?.gateway && r?.embed) {
        setCheckoutResult(r); // opens the on-site PaymentModal overlay, and holds the button
        return;
      }
      toast.error("Could not start checkout. Please try again.");
    } catch (err) {
      toast.error((err as Error)?.message || "Could not start checkout. Please try again.");
    } finally {
      press.release();
      setSubmitting(false);
    }
  }

  function shareReferral() {
    if (!success) return;
    const base = typeof window !== "undefined" ? window.location.origin : "";
    // /auth captures `ref` and stamps it onto the recipient's waitlist signup,
    // crediting the inviter. The marketing root (`/`) ignores the param, so
    // pointing referrals there silently drops attribution.
    const url = `${base}/auth?ref=${success.referralCode}&n=${clientNonce()}`;
    if (navigator.share) {
      navigator.share({
        title: "Peakhour — early access",
        text: "I just joined the Peakhour waitlist. Skip the line:",
        url,
      }).catch(() => {/* user dismissed */});
    } else {
      navigator.clipboard
        .writeText(url)
        .then(() => toast.success("Referral link copied"))
        .catch(() => toast.error("Could not copy link — copy it manually below"));
    }
  }

  return (
    <>
    <Sheet open={open} onOpenChange={handleClose}>
      <SheetContent className="sm:max-w-md flex flex-col">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {mode === "waitlist" ? (
              <>
                <Sparkles className="size-5 text-brand-label" />
                Peakhour Suite is opening soon
              </>
            ) : (
              <>Unlock {featureName || "this feature"}</>
            )}
          </SheetTitle>
          <SheetDescription>
            {success
              ? "You're in line. We'll email you when access opens."
              : mode === "waitlist"
                ? `Reserve your spot${featureName ? ` for ${featureName}` : ""}. Founding members lock in early-access perks.`
                : (featureTagline ?? "Choose a plan to unlock this and the rest of Peakhour Suite.")}
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 flex-1 overflow-auto space-y-5">
          {/* Locked-feature preview block */}
          {!success && featureName ? (
            <div className="rounded-lg border bg-card p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Feature
              </p>
              <p className="mt-1 text-sm font-medium">{featureName}</p>
              {featureTagline ? (
                <p className="mt-1 text-sm text-muted-foreground">{featureTagline}</p>
              ) : null}
              {featureKey ? (
                <p className="mt-2 font-mono text-micro text-muted-foreground">{featureKey}</p>
              ) : null}
            </div>
          ) : null}

          {/* Waitlist form */}
          {mode === "waitlist" && !success ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!submitting) submitWaitlist();
              }}
              className="space-y-4"
            >
              <div>
                <Label htmlFor="upgrade-email">Email</Label>
                <Input
                  id="upgrade-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={Boolean(user?.email)}
                  className={user?.email ? "bg-muted" : undefined}
                  required
                />
                {user?.email ? (
                  <p className="text-xs text-muted-foreground mt-1">
                    Signed-in email. Sign out and resubmit to use a different one.
                  </p>
                ) : null}
              </div>
              <div>
                <Label htmlFor="upgrade-context">
                  Tell us how you&apos;d use this
                  <span className="text-xs font-normal text-muted-foreground ml-1">(optional, shapes what we ship first)</span>
                </Label>
                <Textarea
                  id="upgrade-context"
                  value={businessContext}
                  onChange={(e) => setBusinessContext(e.target.value)}
                  placeholder="e.g. We post on LinkedIn 3×/week and want a writer agent that picks up our brand voice."
                  maxLength={2048}
                  rows={4}
                />
              </div>
            </form>
          ) : null}

          {/* Checkout mode: confirm + hand off to the hosted gateway. */}
          {mode === "checkout" && !success ? (
            <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
              You&apos;ll be taken to our secure checkout to complete your
              subscription. You can cancel anytime from your billing settings.
            </div>
          ) : null}

          {/* Success card */}
          {success ? (
            <div className="space-y-4">
              <div className="rounded-lg border bg-card p-4 flex items-start gap-3">
                <div className="rounded-full bg-success/15 p-2 mt-0.5">
                  <Check className="size-4 text-success-on-tint" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">You&apos;re in line</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {success.position
                      ? `Position #${fmtNum(success.position)}`
                      : "Position will update on your next visit"}
                  </p>
                  {success.foundingMember ? (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-label">
                      <Sparkles className="size-3" />
                      Founding Member — early-access perks locked in
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="rounded-lg border p-4 space-y-2">
                <p className="text-sm font-medium">Skip 5 spots</p>
                <p className="text-xs text-muted-foreground">
                  Invite a friend with your code; both of you move up the line.
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded bg-muted px-3 py-1.5 font-mono text-xs">
                    {success.referralCode}
                  </code>
                  <Button size="sm" variant="outline" onClick={shareReferral} aria-label="Share referral link">
                    <Share2 className="size-3.5 mr-1.5" />
                    Share
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <SheetFooter>
          {success ? (
            <Button onClick={() => handleClose(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleClose(false)} disabled={submitting}>
                Maybe later
              </Button>
              <Button
                onClick={mode === "checkout" ? submitCheckout : submitWaitlist}
                disabled={submitting || !!checkoutResult || (mode === "checkout" && !tier) || (mode === "checkout" && roleNote !== null)}
                title={mode === "checkout" ? (roleNote ?? undefined) : undefined}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    {mode === "checkout" ? "Starting…" : "Saving…"}
                  </>
                ) : (
                  <>
                    <Mail className="size-4 mr-2" />
                    {mode === "waitlist" ? "Reserve my spot" : "Continue to checkout"}
                  </>
                )}
              </Button>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
    <PaymentModal
      checkout={checkoutResult}
      onOpenChange={(o) => {
        if (!o) setCheckoutResult(null);
      }}
      onSuccess={() => {
        setCheckoutResult(null);
        toast.success("Payment received — activating your plan…");
      }}
    />
    </>
  );
}
