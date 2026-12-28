"use client";

import { useRoleNote } from "@/hooks/use-role-abilities";
import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Check, Globe, ArrowRight } from "lucide-react";
import { BusinessExplainer } from "@/components/onboarding/business-explainer";
import { SetupAlert, SetupCard, SetupHead, SetupSpinner, setupMainButton, setupTextLink } from "@/components/onboarding/setup-parts";
import { ChannelLogo } from "@/components/console/channel-logo";
import { cn } from "@/lib/utils";
import { HOME_ROUTE } from "@/lib/nav-home";

interface ClassifyResponse {
  kind: string;
  canonicalUrl: string;
  hostname: string;
  handle?: string;
}

interface ExtractResponse {
  profile: {
    displayName: string;
    type: "business" | "individual";
    businessCategory: string;
    businessType?: string;
    description: string;
    valueProposition?: string;
    avatarUrl?: string;
    location?: { city?: string; country?: string };
    taxonomy?: unknown;
    brandVoice?: unknown;
    confidence: number;
  };
  url: string;
  urlKind: string;
  hostname: string;
}

/** One of each kind of link that works, with the app's own logo. */
const URL_EXAMPLES: { label: string; channel?: string }[] = [
  { label: "yourcompany.com" },
  { label: "google.com/maps/place/…", channel: "google" },
  { label: "instagram.com/you", channel: "instagram" },
  { label: "linkedin.com/in/you", channel: "linkedin" },
  { label: "youtube.com/@you", channel: "youtube" },
];

const KIND_LABEL: Record<string, string> = {
  website: "Website",
  instagram: "Instagram profile",
  linkedin_personal: "LinkedIn profile",
  linkedin_company: "LinkedIn company page",
  youtube: "YouTube channel",
  x: "X profile",
  tiktok: "TikTok profile",
  facebook: "Facebook page",
  threads: "Threads profile",
  pinterest: "Pinterest profile",
  beehiiv: "Beehiiv newsletter",
  substack: "Substack newsletter",
  medium: "Medium publication",
  ghost: "Ghost site",
  wordpress: "WordPress site",
  shopify: "Shopify store",
  google_business: "Google Business listing",
  other: "Link",
};

// /extract-from-prompt accepts 20-4096 chars; the UI caps at a tight
// elevator-pitch length so descriptions stay extraction-friendly.
const DESCRIPTION_MIN = 20;
const DESCRIPTION_MAX = 320;

export default function AddBusinessPage() {
  return (
    <Suspense>
      <AddBusinessContent />
    </Suspense>
  );
}

/** Set while an onboarded org adds another business (see the redirect below). */
const ADDING_ANOTHER_KEY = "onboarding:addingAnother";

function AddBusinessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { org, isLoading: authLoading } = useAuth();
  const roleNote = useRoleNote("manage", "add a business");
  const [url, setUrl] = useState(searchParams.get("url") ?? "");
  const [classified, setClassified] = useState<ClassifyResponse | null>(null);
  const [classifyError, setClassifyError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  // Manual path — for SMBs with no usable link (or a password-walled store):
  // a short description feeds /extract-from-prompt (same downstream contract).
  const [mode, setMode] = useState<"link" | "describe">("link");
  const [description, setDescription] = useState("");

  // ★TWO WAYS IN. As first-run onboarding, a completed org goes to the
  // dashboard instead of restarting. From the workspace menu's "Add a business"
  // (`?another=1`), a completed org is exactly who is here: it is adding a
  // second business, which /v1/onboarding/confirm creates under the same org
  // (plan-gated there). Bouncing that caller home made the menu item do nothing.
  //
  // ★AND IT SURVIVES THE ROUND TRIP. The about step's "Not me" comes back here
  // without the query, so the intent is kept for the tab in sessionStorage
  // (`ADDING_ANOTHER_KEY`, cleared once the business is created).
  const addingAnotherParam = searchParams.get("another") === "1";
  useEffect(() => {
    if (authLoading) return;
    let addingAnother = addingAnotherParam;
    try {
      if (addingAnotherParam) sessionStorage.setItem(ADDING_ANOTHER_KEY, "1");
      else addingAnother = sessionStorage.getItem(ADDING_ANOTHER_KEY) === "1";
    } catch {
      /* storage blocked: the query alone decides */
    }
    if (addingAnother) return;
    if (org?.onboarding?.completed) {
      router.replace(HOME_ROUTE);
    }
  }, [authLoading, addingAnotherParam, org, router]);

  // Live classify on input change. 300ms debounce + cancel flag so a
  // slow earlier response can't clobber a fresh later one (response
  // ordering ≠ request ordering). Skipped while submitting — a stale
  // classify resolving mid-submit would visually flicker the chip.
  useEffect(() => {
    if (submitting) return;
    setClassifyError("");
    const trimmed = url.trim();
    if (trimmed.length < 4) {
      setClassified(null);
      return;
    }
    let cancelled = false;
    const timeoutId = setTimeout(() => {
      api
        .post<ClassifyResponse>("/v1/onboarding/classify", { url: trimmed })
        .then((r) => {
          if (!cancelled) setClassified(r);
        })
        .catch((err) => {
          if (cancelled) return;
          if (err instanceof ApiError && err.code === "INVALID_URL") {
            setClassifyError(err.message);
            setClassified(null);
            return;
          }
          // Transient error — don't wipe a previously-good classification
          // (the user might have hit a network blip mid-typing).
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [url, submitting]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    if (mode === "describe" ? description.trim().length < DESCRIPTION_MIN : !url.trim()) return;

    setSubmitting(true);
    try {
      const result =
        mode === "describe"
          ? await api.post<ExtractResponse>("/v1/onboarding/extract-from-prompt", {
              text: description.trim(),
            })
          : await api.post<ExtractResponse>("/v1/onboarding/extract", {
              url: url.trim(),
            });
      // Stash for the next step. sessionStorage survives a refresh in the
      // same tab — our 3 steps are a single user flow.
      sessionStorage.setItem("onboarding:extract", JSON.stringify(result));
      router.push("/onboarding/about");
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("We couldn't read that link. Please try another.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const switchMode = (to: "link" | "describe") => {
    setMode(to);
    setSubmitError("");
  };

  return (
    <div className="space-y-3.5">
      <SetupHead title="Tell us about you">
        {mode === "link"
          ? "Paste any link: your website, your Google Business listing, a social profile or a newsletter. We'll figure out the rest."
          : "A few sentences about what you do, what you sell and where. We'll set up your profile from that."}
      </SetupHead>

      <SetupCard>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {mode === "link" ? (
            <div className="space-y-2">
              <Label htmlFor="url" className="text-[13px] font-semibold">
                Your link
              </Label>
              <Input
                id="url"
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="https://yourcompany.com or instagram.com/yourhandle"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="h-11"
                aria-invalid={classifyError ? true : undefined}
                aria-describedby={classifyError ? "url-error" : undefined}
                disabled={submitting}
                autoFocus
              />
              {classified && (
                <p className="flex items-center gap-1.5 text-[13px] text-success-on-tint">
                  <Check aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>
                    Looks like a{vowelStart(KIND_LABEL[classified.kind]) ? "n" : ""} {KIND_LABEL[classified.kind] ?? "link"}
                    {classified.handle ? ` for @${classified.handle}` : ""}
                  </span>
                </p>
              )}
              {classifyError && (
                <p id="url-error" className="text-[13px] text-destructive-on-tint">
                  {classifyError}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="business-description" className="text-[13px] font-semibold">
                About your business
              </Label>
              <Textarea
                id="business-description"
                placeholder="e.g. Celsius is a women’s fashion boutique in Mumbai. We sell dresses, co-ords and resort wear online across India."
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, DESCRIPTION_MAX))}
                rows={5}
                className="resize-none"
                disabled={submitting}
                autoFocus
              />
              <p className="text-right text-xs text-muted-foreground">
                {description.trim().length < DESCRIPTION_MIN
                  ? `At least ${DESCRIPTION_MIN} characters`
                  : `${description.length}/${DESCRIPTION_MAX}`}
              </p>
            </div>
          )}

          {submitError && (
            <SetupAlert>
              {submitError}
              {mode === "link" && (
                <button type="button" className={cn(setupTextLink, "mt-1 block text-inherit")} onClick={() => switchMode("describe")}>
                  Or describe your business instead
                </button>
              )}
            </SetupAlert>
          )}

          {roleNote ? <p className="text-center text-sm text-muted-foreground">{roleNote}</p> : null}
          <Button
            type="submit"
            className={cn(setupMainButton, "w-full")}
            title={roleNote ?? undefined}
            disabled={
              roleNote !== null ||
              submitting ||
              (mode === "link"
                ? url.trim().length < 4
                : description.trim().length < DESCRIPTION_MIN)
            }
          >
            {submitting ? (
              <>
                <SetupSpinner />
                {mode === "link" ? "Reading your page…" : "Setting up your profile…"}
              </>
            ) : (
              <>
                Continue
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>

          <p className="text-center text-[13.5px] text-muted-foreground">
            {mode === "link" ? "No link, or a password-protected site?" : "Have a link after all?"}{" "}
            <button type="button" className={setupTextLink} disabled={submitting} onClick={() => switchMode(mode === "link" ? "describe" : "link")}>
              {mode === "link" ? "I’ll enter it manually" : "Paste it instead"}
            </button>
          </p>
        </form>
      </SetupCard>

      {mode === "link" && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[12.5px] text-muted-foreground">
          <b className="font-semibold">Links that work:</b>
          {URL_EXAMPLES.map((ex) => (
            <span key={ex.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {ex.channel ? <ChannelLogo channel={ex.channel} size={14} /> : <Globe aria-hidden="true" className="size-3.5" />}
              {ex.label}
            </span>
          ))}
        </div>
      )}

      <BusinessExplainer />
    </div>
  );
}

function vowelStart(s: string | undefined): boolean {
  if (!s) return false;
  return /^[aeiouAEIOU]/.test(s);
}
