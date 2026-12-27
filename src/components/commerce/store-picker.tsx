"use client";

import { usePathname } from "next/navigation";
import { Store } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActiveStore } from "@/providers/active-store-provider";
import { channelHasCodTools, codStoreOf } from "@/lib/api/commerce-orders";

const PLATFORM_LABEL: Record<string, string> = { shopify: "Shopify", woocommerce: "WooCommerce" };

/**
 * Which store the commerce pages show, for a business with more than one.
 *
 * ★RENDERS NOTHING WITH ONE STORE. A single-store business has nothing to pick,
 * and a picker with one option is a control that does nothing. With two or
 * more, every commerce figure, queue and dial below it is that store's.
 *
 * ★AND NOT ON THE ASSISTANT PAGE. Its preview grounds on the business's primary
 * store (the api route takes no store), so a picker there would claim a scope
 * the answers do not have.
 */
const UNSCOPED_PAGES = ["/dashboard/commerce/assistant"];
/** ★Orders lists and totals every store; there the pick chooses only whose cash-on-delivery tools are shown, so it is named that and offers only stores that have them. */
const TOOL_PICK_PAGES = ["/dashboard/commerce/orders"];

export function StorePicker() {
  const pathname = usePathname();
  const active = useActiveStore();
  const { pick } = active;
  const toolsOnly = TOOL_PICK_PAGES.some((p) => pathname?.startsWith(p));
  const stores = toolsOnly ? active.stores.filter((s) => channelHasCodTools(s.platform)) : active.stores;
  const store = toolsOnly ? codStoreOf(active).store : active.store;
  if (stores.length < 2 || !store) return null;
  if (UNSCOPED_PAGES.some((p) => pathname?.startsWith(p))) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm md:px-6">
      <Store className="size-4 text-muted-foreground" aria-hidden />
      <label htmlFor="commerce-store" className="text-muted-foreground">
        {toolsOnly ? "Store for cash-on-delivery tools" : "Store"}
      </label>
      <Select value={store.merchantId} onValueChange={pick}>
        <SelectTrigger id="commerce-store" className="h-8 w-auto min-w-48 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {stores.map((s) => (
            <SelectItem key={s.merchantId} value={s.merchantId}>
              {s.name}
              <span className="ml-2 text-xs text-muted-foreground">
                {PLATFORM_LABEL[s.platform] ?? s.platform}
                {s.currency ? ` · ${s.currency}` : ""}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
