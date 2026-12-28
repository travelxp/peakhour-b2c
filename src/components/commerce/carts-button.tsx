"use client";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Tile, TileGrid } from "@/components/console/tile";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useSaveWaSettings, useWaOverview } from "@/hooks/use-wa-marketing";
import { useActiveStore } from "@/providers/active-store-provider";
import { useLocale } from "@/hooks/use-locale";
import { StaleBanner } from "@/components/commerce/carts-ac-parts";
import { CartButtonBlocked } from "@/components/commerce/carts-button-block";
import { buttonWhatsappState, buttonHintWords, cartButtonBlock, cartThemeStep, NOT_ON_STORE_LINE, THEME_UNKNOWN_LINE, THEME_UNKNOWN_SAVE_LINE, THEME_ADD_SAVE_LINE, sampleCartCode, cartThemeLink } from "@/lib/carts-ac";
import { BRAND_COLORS } from "@/components/brand/brand-colors";
import { moneyMinor, type WaOverview } from "@/lib/wa-marketing";

/**
 * Commerce › Abandoned carts › Get my cart on WhatsApp (owner approved 2026-12-23). A button on the store's cart: the shopper taps it, WhatsApp opens with a message ready, and the message they send is their consent.
 * The preview is drawn from the store's name and two SAMPLE items, never a real cart. Decided: one engine, a saved cart joins the same reminders (api AC-BUTTON). ★ An older api sends no `cartButton`: the page says so and shows no switch.
 */
export function CartsButtonPage() {
  return (
    <CommerceGate name="Abandoned carts">
      <StoreRequired what="Get my cart on WhatsApp"><ButtonBody /></StoreRequired>
    </CommerceGate>
  );
}

export function ButtonBody() {
  const q = useWaOverview();
  if (q.isPending) return <LoadingState shape="list" label="Loading the cart button" />;
  // ★ error only when there is nothing to show (review 2026-12-25): the 5 s test-status poll shares this read, and a failed refresh keeps the page
  if (!q.data) return <ErrorState what="the cart button" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  if (!q.data.supported) return <p className="text-sm text-muted-foreground">The cart button works with Shopify stores. Connect a Shopify store to use it.</p>;
  return (
    <>
      {q.isError && <StaleBanner onRetry={() => void q.refetch()} />}
      <ButtonView data={q.data} onRetry={() => void q.refetch()} />
    </>
  );
}

export function ButtonView({ data, onRetry }: { data: WaOverview; onRetry: () => void }) {
  const save = useSaveWaSettings();
  const { store } = useActiveStore();
  const { formatNumber } = useLocale();
  const b = data.recovery.cartButton;
  const name = store?.name || "your store";
  const theme = cartThemeLink(data.recovery.cartEmbedUrl, data.recovery.shopHandle);
  const blocked = b ? cartButtonBlock(b) !== null : false;
  if (!b) return <p role="note" className="text-sm text-muted-foreground" data-button="absent">The cart button is not available from this version of the service yet. Nothing was changed.</p>;
  const cur = data.currency ?? store?.currency ?? null;
  const price = (n: number) => (cur ? ` ${moneyMinor(n, cur, formatNumber)}` : "");
  const code = sampleCartCode(store?.name);
  const line = `You'll get your cart and offers from ${name} on WhatsApp. Reply STOP anytime.`;
  const msg = `Hi ${name}, please send my cart here. Offers on WhatsApp are fine too. (cart ${code})`;
  const themeStep = cartThemeStep(b);
  // ★ `== null`: an api that sends no counts at all (undefined) hides the tiles like a failed read does, never a crash or zeros
  const c = b.counts;
  return (
    <div className="flex flex-col gap-4" data-button="ready">
      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">Button</h2>
        {/* ★ Blocked and not added: no switch (a press could not work), only why and the button that fixes it. Added: the switch stays, so it can always be turned off. */}
        {(!blocked || b.enabled !== false) && (
          <div className="flex items-center gap-3">
            <Switch id="cb-enabled" checked={b.enabled === true} disabled={save.isPending || b.enabled === null} onCheckedChange={(v) => save.mutate({ cartButton: { enabled: v } })} />
            <Label htmlFor="cb-enabled" className="flex flex-col items-start gap-px">
              <span className="font-semibold">Show the button in my store</span>
              {/* "On, in the cart page" would be false while the button is hidden */}
              {!(blocked && b.enabled === true) && <span className="text-micro font-normal text-muted-foreground">{buttonHintWords(b.enabled)}</span>}
            </Label>
          </div>
        )}
        {b.enabled === null && <p role="alert" className="text-sm text-destructive" data-button-unread>Couldn&apos;t read the cart button setting. <button type="button" className="underline" onClick={onRetry}>Try again</button></p>}
        {buttonWhatsappState(b) === "unread" && <p role="alert" className="text-sm text-destructive" data-button-wa-unread>Couldn&apos;t check WhatsApp. <button type="button" className="underline" onClick={onRetry}>Try again</button></p>}
        <CartButtonBlocked key={store?.merchantId ?? ""} button={b} theme={theme} onRefresh={onRetry} />
        {save.isError && <p role="alert" className="text-sm text-destructive">{save.error instanceof Error ? save.error.message : "We could not save that."} Nothing was changed.</p>}
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="font-semibold">Where</dt>
          <dd>Cart page and cart drawer <span className="block text-micro text-muted-foreground">Not on product pages: a shopper with an empty cart has nothing to save.</span></dd>
          <dt className="font-semibold">Button text</dt>
          <dd>Get my cart on WhatsApp</dd>
          <dt className="font-semibold">Line under the button</dt>
          <dd>{line} <span className="block text-micro text-muted-foreground">Fixed wording: it tells the shopper what they agree to.</span></dd>
          <dt className="font-semibold">Message the shopper sends</dt>
          <dd>{msg} <span className="block text-micro text-muted-foreground">The cart code is added for you. The shopper can edit the message before sending; if they remove the cart code, Peakhour still replies but cannot restore the cart.</span></dd>
          {themeStep !== "none" && (
            <>
              <dt className="font-semibold">Add it to your theme</dt>
              <dd data-theme-step={themeStep}>
                {themeStep === "unconfirmed" && <span className="block">{NOT_ON_STORE_LINE}</span>}
                {themeStep === "unknown" && <span className="block">{theme?.switchedOn ? THEME_UNKNOWN_SAVE_LINE : THEME_UNKNOWN_LINE}</span>}
                {themeStep === "add" && theme?.switchedOn && <span className="block">{THEME_ADD_SAVE_LINE}</span>}
                {/* the menu path is for finding the switch by hand: not needed where the link turns it on */}
                {!theme?.switchedOn && <span>Online Store › Themes › Customize › App embeds › Peakhour cart button</span>}
                {theme && <> <a className="underline" href={theme.url} target="_blank" rel="noreferrer">Open theme editor ↗</a></>}
              </dd>
            </>
          )}
        </dl>
        <p className="text-micro text-muted-foreground">Free. Peakhour&apos;s reply goes inside WhatsApp&apos;s 24-hour window after the shopper writes, so Meta does not charge for it. No Peaks are used.</p>
      </section>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-preview>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">What the shopper sees</h2>
          <span className="text-micro text-muted-foreground">your cart drawer, then WhatsApp · sample items</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2.5 rounded-xl border bg-card p-3.5 text-[0.8125rem]" aria-label="Sample cart drawer">
            <div className="flex justify-between gap-2"><span>Sample item ×2</span><span>{price(590000).trim()}</span></div>
            <div className="flex justify-between gap-2"><span>Another sample item</span><span>{price(64000).trim()}</span></div>
            <div className="rounded-lg bg-foreground p-2.5 text-center font-semibold text-background">Check out</div>
            <div className="flex items-center justify-center gap-2 rounded-lg border-[1.5px] p-2 font-semibold" style={{ borderColor: BRAND_COLORS.whatsapp }}>Get my cart on WhatsApp</div>
            <p className="text-center text-micro leading-snug text-muted-foreground">{line}</p>
          </div>
          <div className="flex flex-col gap-2 rounded-xl bg-muted p-3" aria-label="Sample WhatsApp conversation">
            <p className="max-w-[86%] self-end rounded-lg bg-card p-2 text-[0.8125rem]">{msg}</p>
            <p className="max-w-[86%] rounded-lg bg-card p-2 text-[0.8125rem]">Here&apos;s your cart: Sample item ×2 and Another sample item. Pick up where you left off: your cart link. Reply STOP to stop messages. <span className="block text-micro text-muted-foreground">sent by Peakhour</span></p>
          </div>
        </div>
      </section>
      {c == null ? (
        <ErrorState what="the button's numbers" reason="Nothing was changed." onRetry={onRetry} />
      ) : (
        <TileGrid>
          <Tile label="Carts saved on WhatsApp" value={formatNumber(c.saved)} source={`last ${c.windowDays} days`} />
          <Tile label="Ordered after saving" value={formatNumber(c.ordered)} source="within 7 days" />
          <Tile label="New WhatsApp contacts" value={formatNumber(c.newContacts)} source={typeof c.alreadyOptedIn === "number" ? `${formatNumber(c.alreadyOptedIn)} had agreed before` : undefined} />
        </TileGrid>
      )}
    </div>
  );
}
