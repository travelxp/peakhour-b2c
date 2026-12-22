"use client";

import { useEffect, useRef, useState } from "react";
import { PriceButton } from "@/components/console/price-button";
import { StatusPill } from "@/components/console/status-pill";
import { priceLabel } from "@/components/console/price";
import { useCommercePreview } from "@/hooks/use-commerce-preview";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useCommerceSummary } from "@/hooks/use-commerce-summary";
import { useActiveStore } from "@/providers/active-store-provider";

/** Chips fill the box; they never send, so a chip never spends Peaks on its own (rule E3). */
const SUGGESTIONS = ["What do you sell?", "Show me something cheap", "Is this available in small?"];

/**
 * "Try it as a shopper": the same catalog-grounded assistant that answers shoppers, run against your connected store. Each test message
 * carries its price on the Send button and in the header, and the card names the store it answers from.
 */
export function CommerceAssistantPreview() {
  const { messages, isLoading, sendMessage } = useCommercePreview();
  const price = useCommercePrice("assistantPreview");
  const active = useActiveStore();
  const summary = useCommerceSummary();
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isLoading]);

  const submit = () => {
    if (!input.trim() || isLoading) return;
    const text = input;
    setInput("");
    void sendMessage(text);
  };

  const label = priceLabel(price);
  const store = active.store;
  const products = summary.data?.inventory.scanned;

  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Try it as a shopper</h2>
        <span className="ml-auto">
          <StatusPill tone="gold">{label ? `Each test message ${label}` : "Each test message uses Peaks"}</StatusPill>
        </span>
      </div>
      <p className="text-micro text-muted-foreground">
        Answers from: <b className="font-semibold text-foreground">{store ? `${store.name} · ${store.shopDomain}` : "your connected store"}</b>
        {products !== undefined ? ` · ${products} products` : ""}
      </p>
      <div ref={scrollRef} role="log" aria-label="Test conversation" className="flex max-h-96 min-h-40 flex-col gap-2 overflow-y-auto">
        {messages.length === 0 && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Ask about your products the way a shopper would, in any language.</p>}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "max-w-[85%] self-end whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground" : "max-w-[85%] self-start whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm"}>
            <span className="sr-only">{m.role === "user" ? "Shopper: " : "Assistant: "}</span>
            {m.content}
            {m.role === "assistant" && m.used?.length ? <small className="mt-1 block text-micro text-muted-foreground">Used: {m.used.join(" \u00b7 ")}</small> : null}
          </div>
        ))}
        {isLoading && <div className="self-start rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Typing…</div>}
      </div>
      {messages.length === 0 && (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => setInput(s)} className="rounded-full border bg-card px-2.5 py-0.5 text-sm hover:bg-muted">
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type what a shopper might ask…"
          aria-label="Message the shopper assistant"
          maxLength={2000}
          className="min-w-44 flex-1 rounded-lg border bg-card px-2.5 py-1.5 text-sm"
        />
        <PriceButton type="submit" price={price} disabled={isLoading || !input.trim()}>
          Send
        </PriceButton>
      </form>
    </section>
  );
}
