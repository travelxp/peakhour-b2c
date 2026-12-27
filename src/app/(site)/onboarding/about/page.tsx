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
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Sparkles, ArrowLeft, ArrowRight, AlertCircle } from "lucide-react";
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

  return (
    <div className="space-y-8">
      <div className="space-y-3 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Is this you?</h1>
        <p className="text-lg text-muted-foreground">
          We read your page. Here&apos;s what we got — confirm or fix anything
          that&apos;s wrong.
        </p>
      </div>

      <Card className="border-2">
        <CardHeader>
          <div className="flex items-start gap-4">
            <Avatar
              avatarUrl={isHttpUrl(profile.avatarUrl) ? profile.avatarUrl! : undefined}
              initials={initials}
            />
            <div className="flex-1 min-w-0">
              {editing ? (
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="text-xl font-semibold h-9"
                  autoFocus
                />
              ) : (
                <CardTitle className="text-2xl truncate">
                  {profile.displayName}
                </CardTitle>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="secondary" className="capitalize">
                  {profile.type}
                </Badge>
                <span>·</span>
                <span>{hostname}</span>
                {!lowConfidence && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-success-on-tint">
                      <Sparkles className="h-3 w-3" />
                      {confidencePct}% confident
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            {editing ? (
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="h-11"
              />
            ) : (
              <p className="text-base leading-relaxed">{profile.description}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="category">Category</Label>
            {editing ? (
              <Select value={businessCategory} onValueChange={setBusinessCategory}>
                <SelectTrigger id="category">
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
            ) : (
              <p className="text-base">
                {BUSINESS_CATEGORIES.find((c) => c.value === profile.businessCategory)?.label
                  ?? profile.businessCategory}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="business-type">What you sell</Label>
            {editing ? (
              <Input
                id="business-type"
                value={businessType}
                maxLength={BUSINESS_TYPE_MAX}
                onChange={(e) => setBusinessType(e.target.value)}
                placeholder="For example: handmade candles"
                className="h-11"
              />
            ) : (
              <p className="text-base">{profile.businessType || "We could not tell. Tap Edit details to say."}</p>
            )}
          </div>

          <fieldset className="space-y-2" disabled={submitting}>
            <legend className="text-sm font-medium leading-none">Who you sell to <span className="font-normal text-muted-foreground">(optional)</span></legend>
            <RadioGroup
              value={marketType}
              onValueChange={(v) => setMarketType(isMarketTypeChoice(v) ? v : "")}
              aria-label="Who you sell to"
              className="gap-2"
            >
              {MARKET_TYPE_CHOICES.map((v) => (
                <div key={v} className="flex items-center gap-2">
                  <RadioGroupItem id={`market-type-${v}`} value={v} />
                  <Label htmlFor={`market-type-${v}`} className="font-normal">{MARKET_TYPE_LABEL[v]}</Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>

          {profile.location?.city && (
            <div className="space-y-2">
              <Label>Location</Label>
              <p className="text-base">
                {[profile.location.city, profile.location.country].filter(Boolean).join(", ")}
              </p>
            </div>
          )}

          {lowConfidence && (
            <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-on-tint">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                We&apos;re not 100% sure — your {urlKindLabel(urlKind)} didn&apos;t
                give us much to work with. Tap <strong>Edit details</strong> to fix
                anything that&apos;s wrong.
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          {buyingFor !== null && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span>Each business has its own plan. Buy one for {buyingFor.name || "this business"} to add it.</span>
              <AddBusinessLauncher key={buyingFor.n} name={buyingFor.name} />
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onClick={() => router.push("/onboarding/add-business")}
              disabled={submitting}
              className="text-muted-foreground"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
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
                variant="ghost"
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
          {roleNote ? <p className="text-micro text-muted-foreground">{roleNote}</p> : null}
          <Button
            size="lg"
            onClick={handleConfirm}
            disabled={submitting || (editing && !displayName.trim()) || roleNote !== null}
            title={roleNote ?? undefined}
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />
                Setting up…
              </span>
            ) : (
              <span className="flex items-center gap-2">
                Yes, that&apos;s me
                <ArrowRight className="h-4 w-4" />
              </span>
            )}
          </Button>
        </CardFooter>
      </Card>
    </div>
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
      <img width={56} height={56} loading="lazy"
        src={avatarUrl}
        alt=""
        className="h-14 w-14 rounded-full object-cover ring-1 ring-border"
        onError={(e) => {
          // Hide on broken; the AI sometimes hallucinates avatar URLs.
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    );
  }
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary ring-1 ring-border">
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
