"use client";

import { useRoleNote } from "@/hooks/use-role-abilities";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SetupAlert, SetupCard, SetupHead, SetupSpinner, setupMainButton } from "@/components/onboarding/setup-parts";
import { HOME_ROUTE } from "@/lib/nav-home";
import { AddBusinessDialog } from "@/components/upgrade/add-business-dialog";
import { isBusinessLimit } from "@/lib/add-business";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MARKET_TYPE_CHOICES, MARKET_TYPE_LABEL, isMarketTypeChoice, type MarketTypeChoice } from "@/lib/market-type-labels";
import { BUSINESS_TYPE_MAX, buildConfirmBody } from "@/lib/onboarding-confirm";

const BUSINESS_CATEGORIES = [
  { value: "health_medical", label: "Health & Medical" },
  { value: "food_beverage", label: "Food & Beverage" },
  { value: "beauty_wellness", label: "Beauty & Wellness" },
  { value: "professional_services", label: "Professional Services" },
  { value: "retail", label: "Retail" },
  { value: "technology", label: "Technology" },
  { value: "education", label: "Education" },
  { value: "creator_media", label: "Creator & Media" },
  { value: "real_estate", label: "Real Estate" },
  { value: "home_services", label: "Home Services" },
  { value: "automotive", label: "Automotive" },
  { value: "hospitality_travel", label: "Hospitality & Travel" },
  { value: "ecommerce", label: "E-Commerce" },
  { value: "finance_insurance", label: "Finance & Insurance" },
  { value: "entertainment", label: "Entertainment" },
  { value: "nonprofit", label: "Non-Profit" },
  { value: "other", label: "Other" },
];

interface ExtractedProfile {
  displayName: string;
  type: "business" | "individual";
  businessCategory: string;
  businessType?: string;
  /** Present when the page read said who the business sells to; pre-selects "Who you sell to". */
  marketType?: string;
  description: string;
  valueProposition?: string;
  avatarUrl?: string;
  location?: { city?: string; country?: string };
  taxonomy?: unknown;
  brandVoice?: unknown;
  confidence: number;
}

interface ExtractStashed {
  profile: ExtractedProfile;
  url: string;
  urlKind: string;
  hostname: string;
}

interface ConfirmResponse {
  org: { _id: string; name: string };
  business: { _id: string; name: string };
  jobId: string;
}

function readStash(): ExtractStashed | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem("onboarding:extract");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    // Minimal shape check — defends against stale schema in
    // sessionStorage from a prior version of the b2c.
    if (
      !parsed
      || typeof parsed !== "object"
      || typeof (parsed as { url?: unknown }).url !== "string"
      || !(parsed as { profile?: unknown }).profile
      || typeof ((parsed as { profile: { displayName?: unknown } }).profile.displayName) !== "string"
    ) {
      sessionStorage.removeItem("onboarding:extract");
      return null;
    }
    return parsed as ExtractStashed;
  } catch {
    sessionStorage.removeItem("onboarding:extract");
    return null;
  }
}

/**
 * Robust initials extractor. Strips emoji / non-letter characters and
 * uses up to two uppercase letters. Falls back to "?" so the avatar
 * never renders an empty bubble.
 */
function getInitials(name: string): string {
  const letters = name.replace(/[^\p{L}]/gu, "");
  if (!letters) return "?";
  return letters.slice(0, 2).toUpperCase();
}

export default function AboutPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const roleNote = useRoleNote("manage", "add a business");
  // Read sessionStorage in the initializer so we don't render
  // anything for one tick before bouncing to step 1 on a missing stash.
  const [stash] = useState<ExtractStashed | null>(readStash);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // ★ADDING ANOTHER BUSINESS IS A PURCHASE (D12, D19; P3.2). Confirm answers
  //  402 for an org whose plan covers no other business; the way on is to buy
  //  its plan, for the name read here. The payment creates the business with
  //  that name only, so its profile is filled in next, on its profile page.
  // `n` counts the 402s: each one opens the purchase afresh for the name as
  // it is then (review R1).
  const [buyingFor, setBuyingFor] = useState<{ name: string; n: number } | null>(null);

  // Edit-mode draft (separate from stash so cancel restores cleanly)
  const [displayName, setDisplayName] = useState(() => stash?.profile.displayName ?? "");
  const [businessCategory, setBusinessCategory] = useState(() => stash?.profile.businessCategory ?? "other");
  const [description, setDescription] = useState(() => stash?.profile.description ?? "");
  const [businessType, setBusinessType] = useState(() => stash?.profile.businessType ?? "");
  // Pre-selected from the read when it said, otherwise none chosen: the question is optional.
  const [marketType, setMarketType] = useState<MarketTypeChoice | "">(() => (isMarketTypeChoice(stash?.profile.marketType) ? stash.profile.marketType : ""));

  // Bounce to step 1 if there's no stash to confirm.
  useEffect(() => {
    if (!stash) router.replace("/onboarding/add-business");
  }, [stash, router]);

  async function handleConfirm() {
    if (!stash) return;
    setError("");
    setSubmitting(true);
    try {
      const result = await api.post<ConfirmResponse>(
        "/v1/onboarding/confirm",
        buildConfirmBody(stash.url, stash.profile, editing ? { displayName, businessCategory, description, businessType } : null, marketType),
      );

      sessionStorage.setItem("onboarding:jobId", result.jobId);
      sessionStorage.removeItem("onboarding:extract");
      // The business exists; "adding another" is done (add-business/page.tsx).
      sessionStorage.removeItem("onboarding:addingAnother");
      await refreshUser();
      router.push("/onboarding/brand-kit");
    } catch (err) {
      if (err instanceof ApiError) {
        // ORG_EXISTS: the user already has an org with this name. Most
        // likely a double-submit or returning user — send them to the
        // dashboard rather than showing a confusing error.
        if (err.code === "ORG_EXISTS") {
          sessionStorage.removeItem("onboarding:extract");
          await refreshUser();
          router.replace(HOME_ROUTE);
          return;
        }
        if (isBusinessLimit(err)) {
          const forName = editing ? displayName.trim() : stash.profile.displayName;
          setBuyingFor((prev) => ({ name: forName, n: (prev?.n ?? 0) + 1 }));
          return;
        }
        setError(err.message);
      } else {
        setError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!stash) return null;

  const { profile, hostname, urlKind } = stash;
  const confidencePct = Math.round(profile.confidence * 100);
  const lowConfidence = profile.confidence < 0.6;
  const initials = getInitials(profile.displayName);

  const location = [profile.location?.city, profile.location?.country].filter(Boolean).join(", ");

  return (
    <div className="space-y-3.5">
      <SetupHead title="Is this you?">
        We read your page. Here&apos;s what we got. Confirm it, or fix anything that&apos;s wrong.
      </SetupHead>

      {lowConfidence && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm text-warning-on-tint">
          <b className="font-semibold">We&apos;re not 100% sure.</b> Your {urlKindLabel(urlKind)} didn&apos;t give us much to work with. Tap Edit
          details to fix anything that&apos;s wrong.
        </div>
      )}

      <SetupCard>
        <div className="flex items-center gap-3">
          <Avatar
            avatarUrl={isHttpUrl(profile.avatarUrl) ? profile.avatarUrl! : undefined}
            initials={initials}
          />
          <div className="min-w-0 flex-1">
            {editing ? (
              <Field id="display-name" label="Name">
                <Input
                  id="display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-11"
                  autoFocus
                />
              </Field>
            ) : (
              <>
                <h2 className="wrap-break-word font-display text-xl leading-tight font-semibold tracking-tight">{profile.displayName}</h2>
                <p className="mt-0.5 wrap-break-word text-[13px] text-muted-foreground">
                  <span className="capitalize">{profile.type}</span> · {hostname}
                  {!lowConfidence && (
                    <>
                      {" "}
                      · <span className="text-success-on-tint">{confidencePct}% confident</span>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>

        {editing ? (
          <>
            <Field id="description" label="Description">
              <Input id="description" value={description} onChange={(e) => setDescription(e.target.value)} className="h-11" />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field id="category" label="Category">
                <Select value={businessCategory} onValueChange={setBusinessCategory}>
                  <SelectTrigger id="category" className="w-full data-[size=default]:h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUSINESS_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="business-type" label="What you sell">
                <Input
                  id="business-type"
                  value={businessType}
                  maxLength={BUSINESS_TYPE_MAX}
                  onChange={(e) => setBusinessType(e.target.value)}
                  placeholder="For example: handmade candles"
                  className="h-11"
                />
              </Field>
            </div>
          </>
        ) : (
          <dl className="grid gap-x-4 text-sm sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-y-2.5">
            <Fact label="Description">{profile.description}</Fact>
            <Fact label="Category">
              {BUSINESS_CATEGORIES.find((c) => c.value === profile.businessCategory)?.label ?? profile.businessCategory}
            </Fact>
            <Fact label="What you sell">
              {profile.businessType || <span className="text-muted-foreground">We could not tell. Tap Edit details to say.</span>}
            </Fact>
            {profile.location?.city && <Fact label="Location">{location}</Fact>}
          </dl>
        )}

        <fieldset className="space-y-1.5" disabled={submitting}>
          <legend className="pb-1.5 text-[13px] font-semibold">Who you sell to <span className="font-normal text-muted-foreground">(optional)</span></legend>
          <RadioGroup
            value={marketType}
            onValueChange={(v) => setMarketType(isMarketTypeChoice(v) ? v : "")}
            aria-label="Who you sell to"
            className="gap-1.5"
          >
            {MARKET_TYPE_CHOICES.map((v) => (
              <Label
                key={v}
                htmlFor={`market-type-${v}`}
                className="cursor-pointer gap-2.5 rounded-lg border px-3 py-[9px] text-[13.5px] leading-snug font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:ring-1 has-data-[state=checked]:ring-primary has-data-[state=checked]:ring-inset"
              >
                <RadioGroupItem id={`market-type-${v}`} value={v} className="border-muted-foreground" />
                {MARKET_TYPE_LABEL[v]}
              </Label>
            ))}
          </RadioGroup>
        </fieldset>

        {error && <SetupAlert>{error}</SetupAlert>}
        {buyingFor !== null && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
            <span className="min-w-[200px] flex-1">Each business has its own plan. Buy one for {buyingFor.name || "this business"} to add it.</span>
            <AddBusinessLauncher key={buyingFor.n} name={buyingFor.name} />
          </div>
        )}
        {roleNote ? <p className="text-micro text-muted-foreground">{roleNote}</p> : null}

        {/* On a phone the main button comes first and the two others share the row under it. */}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2 *:h-11 *:flex-1 sm:*:h-9 sm:*:flex-none">
            <Button
              variant="ghost"
              onClick={() => router.push("/onboarding/add-business")}
              disabled={submitting}
              className="text-muted-foreground"
            >
              <ArrowLeft aria-hidden="true" />
              Not me
            </Button>
            {!editing ? (
              <Button
                variant="outline"
                onClick={() => setEditing(true)}
                disabled={submitting}
              >
                Edit details
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => {
                  setEditing(false);
                  setDisplayName(profile.displayName);
                  setBusinessCategory(profile.businessCategory);
                  setDescription(profile.description);
                  setBusinessType(profile.businessType ?? "");
                }}
              >
                Cancel edits
              </Button>
            )}
          </div>
          <Button
            className={setupMainButton}
            onClick={handleConfirm}
            disabled={submitting || (editing && !displayName.trim()) || roleNote !== null}
            title={roleNote ?? undefined}
          >
            {submitting ? (
              <>
                <SetupSpinner />
                Setting up…
              </>
            ) : (
              <>
                Yes, that&apos;s me
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </SetupCard>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-semibold">{label}</Label>
      {children}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-[13px] text-muted-foreground sm:pt-px">{label}</dt>
      <dd className="mb-2.5 min-w-0 wrap-break-word sm:mb-0">{children}</dd>
    </>
  );
}

/** The purchase for the business read here, reopened from the note if the
 *  buyer closes it. */
function AddBusinessLauncher({ name }: { name: string }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Choose a plan
      </Button>
      <AddBusinessDialog
        open={open}
        onOpenChange={setOpen}
        defaultName={name}
        description={`${name || "This business"} is created as soon as its plan is paid for. You'll fill in its profile next.`}
        nextFor={() => "/dashboard/growth/campaigns/audiences/business"}
      />
    </>
  );
}

function Avatar({ avatarUrl, initials }: { avatarUrl?: string; initials: string }) {
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img width={52} height={52} loading="lazy"
        src={avatarUrl}
        alt=""
        className="size-[52px] shrink-0 rounded-full object-cover ring-1 ring-border"
        onError={(e) => {
          // Hide on broken; the AI sometimes hallucinates avatar URLs.
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    );
  }
  return (
    <div className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-brand-soft text-[17px] font-semibold text-brand-ink">
      {initials}
    </div>
  );
}

function isHttpUrl(s: string | undefined): boolean {
  if (!s) return false;
  return /^https?:\/\//i.test(s);
}

function urlKindLabel(kind: string): string {
  const map: Record<string, string> = {
    instagram: "Instagram profile",
    linkedin_personal: "LinkedIn profile",
    linkedin_company: "LinkedIn page",
    youtube: "YouTube channel",
    x: "X profile",
    tiktok: "TikTok profile",
    facebook: "Facebook page",
    threads: "Threads profile",
    pinterest: "Pinterest page",
    beehiiv: "newsletter",
    substack: "newsletter",
    medium: "publication",
    website: "website",
  };
  return map[kind] ?? "page";
}
