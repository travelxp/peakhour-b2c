"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CountryPicker } from "@/components/ads/country-picker";
import { DrivePicker } from "@/components/drive/drive-picker";
import { takesLine, useMediaRule, type MediaDestination } from "@/lib/media-rules";

/** Where the ad image goes: one place, so the picker, the hint and the server's rule are the same row. */
const AD_IMAGE: MediaDestination = { kind: "ad", placement: "meta_ad_image" };
import { PAUSE_ONLY_NOTICE } from "@/lib/ad-account-copy";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MetaLaunchError,
  metaAdsApi,
  type MetaAdAccount,
  type MetaAdSet,
  type MetaAdSetEdit,
  type MetaAdsPage,
  type MetaCampaign,
  type MetaCampaignEdit,
  type MetaPagePost,
} from "@/lib/api/meta-ads";
import { ApiError } from "@/lib/api";
import { AdvertisingDeclarationDialog } from "@/components/ads/advertising-declaration-dialog";
import { DeclarationRefusalButton } from "@/components/ads/declaration-refusal-button";
import { CeilingRefusalButton } from "@/components/ads/ceiling-refusal-button";
import { ceilingRefusalFixOf, type CeilingRefusalFix } from "@/lib/ads-ceiling-refusal";
import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import { declarationGateFor, isDeclarationRefusal } from "@/lib/ads-declaration-gate";
import { adImageUploadFailure, metaAdAccountOptionLabel, metaAdsErrorMessage, metaAdsNeedsReconnect, metaBudgetLabel, metaCreatesInLine, metaInLine } from "@/lib/meta-ads-view";
import {
  EMPTY_NEW_CAMPAIGN,
  META_CREATE_OBJECTIVES,
  META_CTAS,
  buildAdSetEdit,
  budgetNotLowerMessage,
  buildBudgetCut,
  buildCampaignEdit,
  budgetKey,
  buildCreateBodies,
  defaultAdsPage,
  isoToDayInZone,
  metaMinorToInput,
  readTargeting,
  validateNewCampaign,
  type AdSetEditForm,
  type MetaCta,
  type MetaCreateObjective,
  type NewCampaignForm,
} from "@/lib/meta-ads-form";

/**
 * MR-F1 — make a Meta campaign, change it, from the dashboard.
 *
 * ★WHY THIS DOES NOT GO THROUGH THE GROWTH ENGINE. The engine's create path is a proposal the engine
 * writes and a merchant approves (`adapters/ads/meta.ts`): it chooses the audience, budget and creative
 * itself. This is the merchant's own form, so it uses the managed routes the panel already reads and
 * pauses through — the ones that write the `ad_campaigns` row the budget cap, the weekly limit and the
 * kill switch read. A campaign made here is therefore watched exactly like one the engine made.
 *
 * ⏸EVERYTHING IS MADE PAUSED. Nothing here can spend; turning it on is the switch in the list.
 */

/** The image upload failed; its message is already merchant-facing. Any other Error is ours and is not shown raw. */
class UploadFailed extends Error {
  constructor(message: string, readonly clearImage: boolean) {
    super(message);
  }
}

const ADS_KEYS = ["meta-ads-campaigns", "meta-ads-adsets", "meta-ads-ads", "meta-ads-insights"] as const;

function useRefreshAds(accountId: string) {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ADS_KEYS) void queryClient.invalidateQueries({ queryKey: [key, accountId] });
  };
}

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} role="alert" className="text-xs text-destructive">
      {text}
    </p>
  ) : null;
}

// ── New campaign ─────────────────────────────────────────────────────────

/**
 * ★THE ACCOUNT IS A CHOICE AMONG THE BUSINESS'S OWN. `accounts` is only the ad accounts the business has enabled (never the
 * whole login's), the Select is prefilled with the one the list is filtered to, else the business's default, and it is always
 * shown with two or more. The api refuses any other account as well.
 */
export function NewCampaignDialog({
  accounts,
  defaultAccountId,
  initialAccountId,
  businessId,
  preferredPageId,
  promote,
  onPromoteClose,
  openOnMount,
  onOpenedOnMount,
  onCreated,
}: {
  /** The business's enabled ad accounts: never empty (the caller renders no dialog without one). */
  accounts: MetaAdAccount[];
  /** The business's default, or null. */
  defaultAccountId: string | null;
  /** The account the campaigns list is filtered to, when it is filtered to one. */
  initialAccountId?: string | null;
  /** The business, so another business's Pages are never served for this one. */
  businessId?: string;
  /** The Page chosen on the Page card, if any: the dialog starts on it. */
  preferredPageId?: string | null;
  /** "Promote a post": opens the dialog with this existing post, from this Page, as the ad. Closing it calls `onPromoteClose`. */
  promote?: { pageId: string; post: MetaPagePost } | null;
  onPromoteClose?: () => void;
  /** Opens the dialog, on mount or whenever it turns true: the New campaign button lands here with `?new=1`. */
  openOnMount?: boolean;
  /** Called once the dialog was opened for `openOnMount`, so the request is spent. */
  onOpenedOnMount?: () => void;
  /** The new campaign's id and the account it was created in, so the list can open it. */
  onCreated: (campaignId: string, accountId: string) => void;
}) {
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(null);
  const account =
    accounts.find((a) => a.id === pickedAccountId) ??
    accounts.find((a) => a.id === initialAccountId) ??
    accounts.find((a) => a.id === defaultAccountId) ??
    accounts[0]!;
  const queryClient = useQueryClient();
  const [ownOpen, setOpen] = useState(Boolean(openOnMount));
  useEffect(() => {
    if (!openOnMount) return;
    setOpen(true);
    onOpenedOnMount?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a request is spent when it opens the dialog
  }, [openOnMount]);
  const open = ownOpen || Boolean(promote);
  // ★DC-2: THE DECLARATION COMES BEFORE THE FORM. However the dialog was asked for (its button, `?new=1`, "Promote a post"),
  // while the api says a create would be refused the declaration is shown INSTEAD of the form, and the moment it is saved the
  // cache says ok and the form opens in its place. Derived from `open`, so no entry point can forget to ask.
  // ★WHILE THE STATUS LOADS NEITHER IS SHOWN (a spinner), so the form never flashes and then unmounts under the merchant.
  const declaration = useAdvertisingDeclarationStatus({ enabled: open });
  const askDeclaration = open && !declaration.isLoading && declarationGateFor("meta", declaration.state);
  const checkingDeclaration = open && declaration.isLoading;
  const formOpen = open && !declaration.isLoading && !declarationGateFor("meta", declaration.state);
  // The refusal that got through anyway (a stale status): the api's message plus a way to fix it.
  const [declarationRefused, setDeclarationRefused] = useState(false);
  const [ceilingFix, setCeilingFix] = useState<CeilingRefusalFix | undefined>();
  const closeDialog = () => {
    setOpen(false);
    onPromoteClose?.();
  };
  const [baseForm, setForm] = useState<NewCampaignForm>(EMPTY_NEW_CAMPAIGN);
  // A promoted post is the ad itself: it rides on the form so validation and the bodies read one thing.
  const form: NewCampaignForm = promote
    ? { ...baseForm, promotedPost: { id: promote.post.id, message: promote.post.message, pictureUrl: promote.post.pictureUrl } }
    : baseForm;
  const [showErrors, setShowErrors] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // ★ONE UPLOAD PER FILE: Meta's library is content-addressed, so a retry after a failed launch reuses the hash
  // instead of putting a duplicate in the merchant's account.
  const uploaded = useRef<{ key: string; hash: string } | null>(null);

  // ★THE PAGE IS A CHOICE AMONG THE PAGES THE ADS LOGIN CAN ADVERTISE FOR. Default: the post's Page when promoting, else the
  // business's saved Page, else the only one there is. A Page without the advertise permission is shown, disabled, with why.
  const pages = useQuery({
    queryKey: ["meta-ads-pages", businessId ?? "none"],
    queryFn: () => metaAdsApi.listPages(),
    enabled: open,
    retry: false,
    staleTime: 60_000,
  });
  const [pickedPageId, setPickedPageId] = useState<string | null>(null);
  const pageList = pages.data?.pages ?? [];
  const usable = pageList.filter((p) => p.canAdvertise);
  // ★A PROMOTED POST'S PAGE IS NOT A DEFAULT: if that Page cannot be advertised for, there is no Page, never the saved one.
  // Only the business's SAVED Page (the api refuses any other): never the first Page, never a Page the login merely lists.
  const savedRow = defaultAdsPage(pageList, pages.data?.savedPageId);
  const noSavedPage = pages.isSuccess && pageList.length > 0 && !pages.data?.savedPageId;
  const pageRow: MetaAdsPage | null = promote ? (savedRow && savedRow.id === promote.pageId ? savedRow : null) : savedRow;
  void pickedPageId;
  void preferredPageId;
  const promoteBlocked = Boolean(promote) && pages.isSuccess && !pageRow;

  const errors = validateNewCampaign(form, account.currency);
  const set = <K extends keyof NewCampaignForm>(key: K, value: NewCampaignForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const shown = showErrors ? errors : {};
  // What Meta takes, in words, from the same rule the picker applies: never typed on this screen.
  const imageRule = useMediaRule(AD_IMAGE);
  const imageHint = imageRule.state === "ready" ? takesLine(imageRule.rule) : "";

  const reset = () => {
    setForm(EMPTY_NEW_CAMPAIGN);
    setShowErrors(false);
    setFailure(null);
    setDeclarationRefused(false);
    setCeilingFix(undefined);
    setPickedAccountId(null);
    setPickedPageId(null);
    uploaded.current = null;
  };

  const create = useMutation({
    // ★THE ACCOUNT IS A VARIABLE, not a closure: the Select is disabled while this runs, and whatever finishes invalidates the
    // account it was STARTED for.
    mutationFn: async (account: MetaAdAccount) => {
      if (!pageRow || (!form.promotedPost && !form.image)) throw new Error("not ready");
      // A promoted post has no image to upload: it is the post as it already stands on the Page.
      let imageHash: string | undefined;
      if (!form.promotedPost && form.image) {
        const key = `${account.id}|${form.image.mediaId}`;
        if (uploaded.current?.key !== key) {
          const upload = await metaAdsApi
            .uploadImage({ adAccountId: account.id, mediaId: form.image.mediaId })
            .catch((err: unknown) => {
              const why = adImageUploadFailure(err);
              throw new UploadFailed(why.message, why.clearImage);
            });
          uploaded.current = { key, hash: upload.imageHash };
        }
        imageHash = uploaded.current.hash;
      }
      const bodies = buildCreateBodies(form, {
        adAccountId: account.id,
        currency: account.currency,
        pageId: pageRow.id,
        imageHash,
      });
      return metaAdsApi.launchCampaign(bodies);
    },
    onSuccess: (made, target) => {
      for (const key of ADS_KEYS) void queryClient.invalidateQueries({ queryKey: [key, target.id] });
      closeDialog();
      reset();
      toast.success("Campaign created and paused. Turn it on when you're ready.");
      onCreated(made.campaignId, target.id);
    },
    onError: (err: unknown, target) => {
      const refusal = err instanceof MetaLaunchError ? err.cause : err;
      setDeclarationRefused(refusal instanceof ApiError && isDeclarationRefusal(refusal.code));
      setCeilingFix(ceilingRefusalFixOf(refusal));
      if (err instanceof MetaLaunchError) {
        const base = metaAdsErrorMessage(err.cause, "Meta didn't accept that campaign.");
        setFailure(
          err.leftBehind
            ? `${base} A paused campaign called "${form.name.trim()}" may be in your Meta account — remove it in Ads Manager before trying again.`
            : `${base} Nothing was created.`,
        );
      } else if (err instanceof UploadFailed) {
        setFailure(err.message);
        // A file that can never work (gone from Drive, not a JPEG or PNG, too big) is let go, so the next press does not resend it.
        if (err.clearImage) set("image", null);
      } else {
        setFailure(metaAdsErrorMessage(err, "Couldn't create the campaign. Nothing was created."));
      }
      for (const key of ADS_KEYS) void queryClient.invalidateQueries({ queryKey: [key, target.id] });
    },
  });

  const submit = () => {
    setShowErrors(true);
    setFailure(null);
    setDeclarationRefused(false);
    setCeilingFix(undefined);
    if (Object.keys(errors).length > 0 || !pageRow) return;
    create.mutate(account);
  };

  return (
    <>
    {checkingDeclaration ? (
      <Dialog open onOpenChange={(next) => !next && closeDialog()}>
        <DialogContent className="sm:max-w-xs" aria-busy>
          <DialogTitle className="sr-only">Checking your advertising declaration</DialogTitle>
          <div role="status" className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Checking your advertising declaration
          </div>
        </DialogContent>
      </Dialog>
    ) : null}
    {askDeclaration ? (
      <AdvertisingDeclarationDialog
        open
        onOpenChange={(next) => {
          if (!next) closeDialog();
        }}
      />
    ) : null}
    <Dialog
      open={formOpen}
      onOpenChange={(next) => {
        if (create.isPending) return;
        // A closed dialog starts clean: no old form, and no old "may be in your Meta account" warning.
        if (!next) reset();
        if (next) setOpen(true);
        else closeDialog();
      }}
    >
      {promote ? null : (
        <DialogTrigger asChild>
          <Button size="sm">
            <Plus className="mr-1.5 size-4" />
            New campaign
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{promote ? "Promote this post" : "New campaign"}</DialogTitle>
          <DialogDescription>
            It starts paused, so nothing runs or costs anything until you turn it on.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {accounts.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="mc-account">Ad account</Label>
              <Select value={account.id} onValueChange={setPickedAccountId} disabled={create.isPending}>
                <SelectTrigger id="mc-account" className="w-full" aria-label="Ad account">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {metaAdAccountOptionLabel(a)}
                      {a.id === defaultAccountId ? " · default" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="mc-name">Campaign name</Label>
            <Input
              id="mc-name"
              value={form.name}
              maxLength={100}
              aria-invalid={Boolean(shown.name)}
              aria-describedby="mc-name-err"
              onChange={(e) => set("name", e.target.value)}
            />
            <FieldError id="mc-name-err" text={shown.name} />
          </div>

          {promote ? null : (
          <div className="space-y-1.5">
            <Label htmlFor="mc-goal">What do you want?</Label>
            <Select value={form.objective} onValueChange={(v) => set("objective", v as MetaCreateObjective)}>
              <SelectTrigger id="mc-goal" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {META_CREATE_OBJECTIVES.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {META_CREATE_OBJECTIVES.find((o) => o.value === form.objective)?.hint}
            </p>
          </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="mc-budget">Daily budget ({account.currency})</Label>
            <Input
              id="mc-budget"
              inputMode="decimal"
              value={form.dailyBudget}
              placeholder="10"
              className="w-40"
              aria-invalid={Boolean(shown.dailyBudget)}
              aria-describedby="mc-budget-err"
              onChange={(e) => set("dailyBudget", e.target.value)}
            />
            <FieldError id="mc-budget-err" text={shown.dailyBudget} />
            <p className="text-xs text-muted-foreground">
              Meta charges your ad account directly, in {account.currency}. This is the most it spends in a day.
            </p>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Who should see it?</legend>
            <div className="space-y-1.5">
              <Label>Countries</Label>
              <CountryPicker
                value={form.countries}
                onChange={(next) => set("countries", next)}
                invalid={Boolean(shown.countries)}
                describedBy="mc-countries-err"
              />
              <FieldError id="mc-countries-err" text={shown.countries} />
            </div>
            <div className="flex gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="mc-age-min">Youngest age</Label>
                <Input
                  id="mc-age-min"
                  inputMode="numeric"
                  value={form.ageMin}
                  className="w-24"
                  aria-invalid={Boolean(shown.ageMin)}
                  aria-describedby="mc-age-min-err"
                  onChange={(e) => set("ageMin", e.target.value)}
                />
                <FieldError id="mc-age-min-err" text={shown.ageMin} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mc-age-max">Oldest age</Label>
                <Input
                  id="mc-age-max"
                  inputMode="numeric"
                  value={form.ageMax}
                  className="w-24"
                  aria-invalid={Boolean(shown.ageMax)}
                  aria-describedby="mc-age-max-err"
                  onChange={(e) => set("ageMax", e.target.value)}
                />
                <FieldError id="mc-age-max-err" text={shown.ageMax} />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Your ad</legend>
            {pages.isLoading ? (
              <Skeleton className="h-5 w-64" />
            ) : pages.isError ? (
              <p role="status" className="text-sm text-destructive">
                {metaAdsErrorMessage(pages.error, "Couldn't read your Facebook Pages just now. Close this and try again.")}
              </p>
            ) : noSavedPage ? (
              <p role="status" className="text-sm text-destructive">
                Pick your Page in Connected accounts first, then try again.{" "}
                <Link href="/dashboard/integrations" className="font-medium underline underline-offset-4">
                  Open Connected accounts
                </Link>
              </p>
            ) : usable.length === 0 ? (
              <p role="status" className="text-sm text-destructive">
                {pageList.length === 0
                  ? "Your Meta login has no Facebook Page, and Meta ads are shown as a Page. Connect a Page under Connected accounts, then try again."
                  : "None of your Facebook Pages lets you run ads. Ask the Page's owner to give you permission to advertise, then try again."}
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="mc-page">Facebook Page</Label>
                <Select
                  value={pageRow?.id ?? ""}
                  onValueChange={setPickedPageId}
                  disabled={create.isPending || Boolean(promote)}
                >
                  <SelectTrigger id="mc-page" className="w-full" aria-label="Facebook Page">
                    <SelectValue placeholder="Choose a Page" />
                  </SelectTrigger>
                  <SelectContent>
                    {pageList.map((p) => (
                      <SelectItem key={p.id} value={p.id} disabled={!p.canAdvertise || !p.isSaved}>
                        {p.name}
                        {p.isSaved ? " · saved" : " · choose it in Connected accounts"}
                        {p.canAdvertise ? "" : " · you can't run ads as this Page"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">People see the ad as coming from this Page.</p>
                {pageRow === null && !promote ? <p className="text-xs text-destructive">Choose the Page this ad is shown as.</p> : null}
              </div>
            )}
            {promoteBlocked ? (
              <p role="status" className="text-sm text-destructive">
                You can&apos;t run ads as that Page any more. Close this and choose a Page you can advertise for.
              </p>
            ) : null}

            {promote ? (
              <div className="flex items-start gap-3 rounded-md border p-3" data-testid="promoted-post">
                {promote.post.pictureUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={promote.post.pictureUrl} alt="" className="size-16 shrink-0 rounded object-cover" />
                ) : null}
                <div className="min-w-0 space-y-1 text-sm">
                  <p className="font-medium">The post you are promoting</p>
                  <p className="line-clamp-3 text-muted-foreground">{promote.post.message || "A post with no text."}</p>
                  <p className="text-xs text-muted-foreground">The ad is this post exactly as it is on your Page.</p>
                </div>
              </div>
            ) : (
              <>
            <div className="space-y-1.5">
              <Label htmlFor="mc-image">Image</Label>
              <div className="flex items-center gap-3">
                {/* The one picker: it applies the Meta ad image rules itself, and the server reads the bytes from Drive, so a Private file works and no link is needed. */}
                <DrivePicker
                  destination={AD_IMAGE}
                  requirePublicUrl={false}
                  needUrl={false}
                  addLabel="Use this image"
                  onSelect={(assets) => {
                    const a = assets[0];
                    if (!a) return;
                    // ★EVERY PICK UPLOADS AFRESH. Drive's Replace keeps a file's id while its bytes change, so a hash cached by id would put
                    // the OLD picture in the ad. The cache only spares a re-upload when the same pick is retried.
                    uploaded.current = null;
                    set("image", { mediaId: a.id, name: a.name || "Your Drive image" });
                  }}
                  trigger={
                    <Button
                      id="mc-image"
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={create.isPending}
                      aria-invalid={Boolean(shown.image)}
                      aria-describedby="mc-image-err"
                    >
                      {form.image ? "Change image" : "Choose an image"}
                    </Button>
                  }
                />
                {form.image && (
                  <span data-testid="mc-image-name" className="truncate text-sm text-muted-foreground">
                    {form.image.name}
                  </span>
                )}
              </div>
              {imageHint && <p className="text-xs text-muted-foreground">{imageHint}</p>}
              <FieldError id="mc-image-err" text={shown.image} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mc-headline">Headline</Label>
              <Input
                id="mc-headline"
                value={form.headline}
                maxLength={80}
                aria-invalid={Boolean(shown.headline)}
                aria-describedby="mc-headline-err"
                onChange={(e) => set("headline", e.target.value)}
              />
              <FieldError id="mc-headline-err" text={shown.headline} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mc-text">Text</Label>
              <Textarea
                id="mc-text"
                rows={3}
                value={form.text}
                maxLength={500}
                aria-invalid={Boolean(shown.text)}
                aria-describedby="mc-text-err"
                onChange={(e) => set("text", e.target.value)}
              />
              <FieldError id="mc-text-err" text={shown.text} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mc-link">Web address people go to</Label>
              <Input
                id="mc-link"
                type="url"
                inputMode="url"
                value={form.link}
                placeholder="https://"
                aria-invalid={Boolean(shown.link)}
                aria-describedby="mc-link-err"
                onChange={(e) => set("link", e.target.value)}
              />
              <FieldError id="mc-link-err" text={shown.link} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mc-cta">Button</Label>
              <Select value={form.cta} onValueChange={(v) => set("cta", v as MetaCta)}>
                <SelectTrigger id="mc-cta" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {META_CTAS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
              </>
            )}
          </fieldset>

          {failure ? (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          ) : null}
          {failure && declarationRefused ? <DeclarationRefusalButton /> : null}
          {failure && ceilingFix ? <CeilingRefusalButton fix={ceilingFix} /> : null}
        </div>

        <DialogFooter className="sm:items-center">
          {/* ★WHERE THE MONEY GOES, next to the button that spends it: the ad account this campaign is created in. */}
          <p className="text-xs text-muted-foreground sm:mr-auto" data-testid="creates-in">
            {metaCreatesInLine(account)}
          </p>
          <Button
            variant="ghost"
            onClick={() => {
              reset();
              closeDialog();
            }}
            disabled={create.isPending}
          >
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending || pages.isLoading || promoteBlocked} aria-busy={create.isPending}>
            {create.isPending ? "Creating…" : "Create paused campaign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

// ── Edit ─────────────────────────────────────────────────────────────────

export function EditCampaignButton({
  account,
  campaign,
}: {
  account: MetaAdAccount;
  campaign: MetaCampaign;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        aria-label={`Edit campaign ${campaign.name}`}
        onClick={() => setOpen(true)}
      >
        <Pencil className="size-3.5" />
      </Button>
      {open ? <EditCampaignSheet account={account} campaign={campaign} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * ★PAUSE-ONLY ACCOUNTS (MR-G4): ONE sheet, for a campaign or an ad set that has a budget of its own: that budget, lowered. No name, no
 * audience, no raise: the api refuses all of them there too (it compares the SAME budget type against Meta's live figure).
 */
export function LowerBudgetButton({
  account,
  level,
  node,
}: {
  account: MetaAdAccount;
  level: "campaign" | "ad set";
  node: { id: string; name: string; dailyBudget?: string; lifetimeBudget?: string };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        aria-label={`Lower budget of ${level} ${node.name}`}
        onClick={() => setOpen(true)}
      >
        <Pencil className="size-3.5" />
      </Button>
      {open ? <LowerBudgetSheet account={account} level={level} node={node} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function LowerBudgetSheet({
  account,
  level,
  node,
  onClose,
}: {
  account: MetaAdAccount;
  level: "campaign" | "ad set";
  node: { id: string; name: string; dailyBudget?: string; lifetimeBudget?: string };
  onClose: () => void;
}) {
  const refresh = useRefreshAds(account.id);
  const key = budgetKey(node);
  const [budget, setBudget] = useState(metaMinorToInput(key ? node[key] : undefined, account.currency));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (body: MetaCampaignEdit) => {
      if (level === "campaign") await metaAdsApi.editCampaign(node.id, body);
      else await metaAdsApi.editAdSet(node.id, body);
    },
    onSuccess: () => {
      refresh();
      toast.success("Budget lowered.");
      onClose();
    },
    onError: (err: unknown) => {
      // The figure on screen was stale: say what Meta shows now, and refresh the lists so the next try starts from it.
      const stale = budgetNotLowerMessage(err, account.currency);
      if (stale) refresh();
      setError(stale ?? metaAdsErrorMessage(err, "Couldn't save that. Nothing was changed."));
    },
  });
  const submit = () => {
    setError(null);
    const body = buildBudgetCut(node, budget, account.currency, level);
    if (body === null) {
      onClose();
      return;
    }
    if ("error" in body) {
      setError(body.error);
      return;
    }
    save.mutate(body);
  };
  return (
    <Sheet open onOpenChange={(next) => (!next && !save.isPending ? onClose() : undefined)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Lower budget</SheetTitle>
          <SheetDescription>{PAUSE_ONLY_NOTICE}</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4">
          <p className="text-sm font-medium">{node.name}</p>
          <div className="space-y-1.5">
            <Label htmlFor="lb-budget">
              {key === "dailyBudget" ? "Daily budget" : "Total budget"} ({account.currency})
            </Label>
            <Input id="lb-budget" inputMode="decimal" value={budget} className="w-40" onChange={(e) => setBudget(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button size="sm" onClick={submit} disabled={save.isPending} aria-busy={save.isPending}>
            {save.isPending ? "Saving…" : "Lower budget"}
          </Button>
          <p className="text-xs text-muted-foreground" data-testid="in-account">
            {metaInLine(account)}
          </p>
        </div>
        <SheetFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Close
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function EditCampaignSheet({
  account,
  campaign,
  onClose,
}: {
  account: MetaAdAccount;
  campaign: MetaCampaign;
  onClose: () => void;
}) {
  const refresh = useRefreshAds(account.id);
  const campaignBudget = budgetKey(campaign);
  const hasBudget = campaignBudget !== null;
  const budgetKind = campaignBudget === "dailyBudget" ? "daily" : "lifetime";
  const [name, setName] = useState(campaign.name);
  const [budget, setBudget] = useState(
    metaMinorToInput(campaignBudget ? campaign[campaignBudget] : undefined, account.currency),
  );
  const [error, setError] = useState<string | null>(null);

  const adSets = useQuery({
    queryKey: ["meta-ads-adsets", account.id, campaign.id],
    queryFn: () => metaAdsApi.listAdSets(account.id, campaign.id),
    retry: false,
    staleTime: 60_000,
  });

  const save = useMutation({
    mutationFn: (body: MetaCampaignEdit) => metaAdsApi.editCampaign(campaign.id, body),
    onSuccess: () => {
      refresh();
      toast.success("Campaign saved.");
      onClose();
    },
    onError: (err: unknown) => setError(metaAdsErrorMessage(err, "Couldn't save that. Nothing was changed.")),
  });

  const submit = () => {
    setError(null);
    const body = buildCampaignEdit(campaign, { name, budget }, account.currency);
    if (body === null) {
      onClose();
      return;
    }
    if ("error" in body) {
      setError(body.error);
      return;
    }
    save.mutate(body);
  };

  return (
    <Sheet open onOpenChange={(next) => (!next && !save.isPending ? onClose() : undefined)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Edit campaign</SheetTitle>
          <SheetDescription>
            Changes go to Meta straight away. Turning the campaign on or off is the switch in the list.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-4">
          <section className="space-y-3" aria-label="Campaign">
            <div className="space-y-1.5">
              <Label htmlFor="ec-name">Campaign name</Label>
              <Input id="ec-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
            </div>
            {hasBudget ? (
              <div className="space-y-1.5">
                <Label htmlFor="ec-budget">
                  {budgetKind === "daily" ? "Daily budget" : "Total budget"} ({account.currency})
                </Label>
                <Input
                  id="ec-budget"
                  inputMode="decimal"
                  value={budget}
                  className="w-40"
                  onChange={(e) => setBudget(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Raising it is checked against your weekly spending limit. Lowering it never is.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This campaign&apos;s budget is set on its ad sets, below.
              </p>
            )}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button size="sm" onClick={submit} disabled={save.isPending} aria-busy={save.isPending}>
              {save.isPending ? "Saving…" : "Save campaign"}
            </Button>
            <p className="text-xs text-muted-foreground" data-testid="in-account">
              {metaInLine(account)}
            </p>
          </section>

          <section className="space-y-4" aria-label="Ad sets">
            <h3 className="text-sm font-medium">Audience and schedule</h3>
            {adSets.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : adSets.isError ? (
              <p role="status" className="text-sm text-muted-foreground">
                {metaAdsErrorMessage(adSets.error, "Couldn't load this campaign's ad sets.")}
                {metaAdsNeedsReconnect(adSets.error) ? " Reconnect Meta from Connected accounts." : ""}
              </p>
            ) : (adSets.data?.adSets ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">This campaign has no ad sets yet.</p>
            ) : (
              (adSets.data?.adSets ?? []).map((s) => (
                <AdSetEditor key={s.id} account={account} adSet={s} onSaved={refresh} />
              ))
            )}
          </section>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Close
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function AdSetEditor({
  account,
  adSet,
  onSaved,
}: {
  account: MetaAdAccount;
  adSet: MetaAdSet;
  onSaved: () => void;
}) {
  const was = readTargeting(adSet.targeting);
  const adSetBudget = budgetKey(adSet);
  const hasBudget = adSetBudget !== null;
  const [form, setForm] = useState<AdSetEditForm>({
    countries: was.countries,
    ageMin: was.ageMin,
    ageMax: was.ageMax,
    budget: metaMinorToInput(adSetBudget ? adSet[adSetBudget] : undefined, account.currency),
    start: isoToDayInZone(adSet.startTime, account.timezone),
    end: isoToDayInZone(adSet.endTime, account.timezone),
  });
  const [error, setError] = useState<string | null>(null);
  const budgetLine = metaBudgetLabel(adSet, account.currency, "adSet");

  const save = useMutation({
    mutationFn: (body: MetaAdSetEdit) => metaAdsApi.editAdSet(adSet.id, body),
    onSuccess: () => {
      onSaved();
      toast.success("Ad set saved.");
    },
    onError: (err: unknown) => setError(metaAdsErrorMessage(err, "Couldn't save that. Nothing was changed.")),
  });

  const submit = () => {
    setError(null);
    const body = buildAdSetEdit(adSet, form, account.currency, account.timezone);
    if (body === null) {
      toast("Nothing to save.");
      return;
    }
    if ("error" in body) {
      setError(body.error);
      return;
    }
    save.mutate(body);
  };
  const id = (suffix: string) => `as-${adSet.id}-${suffix}`;

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div>
        <p className="text-sm font-medium">{adSet.name}</p>
        <p className="text-xs text-muted-foreground">
          {adSet.status} · {budgetLine.text}
        </p>
      </div>

      {was.finerGeo ? (
        <p className="text-xs text-muted-foreground">
          This ad set targets specific cities or regions. Change where it runs in Meta Ads Manager; you can still
          change the ages here.
        </p>
      ) : (
        <div className="space-y-1.5">
          <Label>Countries</Label>
          <CountryPicker value={form.countries} onChange={(countries) => setForm((f) => ({ ...f, countries }))} />
        </div>
      )}
      <div className="flex gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={id("min")}>Youngest age</Label>
          <Input
            id={id("min")}
            inputMode="numeric"
            className="w-24"
            value={form.ageMin}
            onChange={(e) => setForm((f) => ({ ...f, ageMin: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("max")}>Oldest age</Label>
          <Input
            id={id("max")}
            inputMode="numeric"
            className="w-24"
            value={form.ageMax}
            onChange={(e) => setForm((f) => ({ ...f, ageMax: e.target.value }))}
          />
        </div>
      </div>

      {hasBudget ? (
        <div className="space-y-1.5">
          <Label htmlFor={id("budget")}>
            {adSetBudget === "dailyBudget" ? "Daily budget" : "Total budget"} ({account.currency})
          </Label>
          <Input
            id={id("budget")}
            inputMode="decimal"
            className="w-40"
            value={form.budget}
            onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))}
          />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={id("start")}>Starts</Label>
          <Input
            id={id("start")}
            type="date"
            value={form.start}
            onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("end")}>Ends</Label>
          <Input
            id={id("end")}
            type="date"
            value={form.end}
            onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Days are in your ad account&apos;s time zone{account.timezone ? ` (${account.timezone})` : ""}.
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button size="sm" onClick={submit} disabled={save.isPending} aria-busy={save.isPending}>
        {save.isPending ? "Saving…" : "Save ad set"}
      </Button>
    </div>
  );
}
