"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { CommerceAssistantPreview } from "@/components/commerce/assistant-preview";
import { Tile, TileGrid } from "@/components/console/tile";
import { TabsStrip, activeTabKey, type TabItem } from "@/components/console/tabs-strip";
import { useAssistantOutcomes, useLeftToConfirm } from "@/hooks/use-commerce-console";
import { outcomeDelta, type OutcomeFigure } from "@/lib/api/commerce-console";
import { OUTCOME_LABELS, OUTCOME_SOURCE, ASSISTANT_CHATS_HREF, ASSISTANT_HANDED_HREF, ASSISTANT_CONFIRM_HREF } from "@/lib/assistant-outcomes";
import { tabFromParam } from "@/lib/assistant-tabs";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { useKbEntryCount, useKbSuggestions } from "@/hooks/use-kb-lists";

// The "What it knows" panel needs its own queries, so it loads after the page paints.
const PoliciesCard = dynamic(() => import("@/components/commerce/policies-card").then((m) => m.PoliciesCard), { ssr: false });
// Each other tab opens on demand, so its editors and reads load only then.
const WhereTab = dynamic(() => import("@/components/commerce/assistant-where").then((m) => m.AssistantWhereCard), { ssr: false });
const AnswersTab = dynamic(() => import("@/components/commerce/knowledge-base").then((m) => m.AnswersTab), { ssr: false });
const UnansweredTab = dynamic(() => import("@/components/commerce/knowledge-base").then((m) => m.UnansweredTab), { ssr: false });
const KnowledgeBaseTab = dynamic(() => import("@/components/commerce/knowledge-base").then((m) => m.KnowledgeBaseTab), { ssr: false });

const WINDOW_WORDS = `last ${COMMERCE_WINDOW_DAYS} days`;
const VS = `the ${COMMERCE_WINDOW_DAYS} days before`;

/**
 * Commerce › Shopper assistant: one page with Try it, Answers, Left to confirm, Knowledge base and Where it's on, the tab kept in the address
 * (`?tab=answers`, `?tab=confirm`, `?tab=knowledge`, `?tab=where`). The three numbers are the last 30 days against the 30 before, in the Shopify app's words.
 * The old `?tab=questions` address opens Left to confirm.
 */
export function AssistantPage() {
  return (
    <CommerceGate name="Shopper assistant">
      <AssistantBody />
    </CommerceGate>
  );
}

function AssistantBody() {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const router = useRouter();
  const suggestions = useKbSuggestions();
  const left = useLeftToConfirm(COMMERCE_WINDOW_DAYS);
  const answers = useKbEntryCount();
  const outcomes = useAssistantOutcomes(COMMERCE_WINDOW_DAYS);
  const raw = params?.get("tab") ?? null;
  // an address from before the rename moves to its new tab, so the strip and the page agree
  useEffect(() => {
    if (raw === "questions") {
      const p = new URLSearchParams(params?.toString() ?? "");
      p.set("tab", "confirm");
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    }
  }, [raw, params, pathname, router]);

  const figure = (f: OutcomeFigure | undefined, label: string, definition: string, href?: string) => {
    const base = { label, href };
    if (outcomes.isPending) return <Tile {...base} na="Loading" />;
    if (outcomes.isError || !f) return <Tile {...base} na="Couldn't read this" />;
    if (f.value === null) return <Tile {...base} na={f.reason ?? "Not counted for this store yet"} />;
    return <Tile {...base} value={String(f.value)} delta={outcomeDelta(f, VS)} source={`${definition} · ${WINDOW_WORDS}`} />;
  };
  const toApprove = suggestions.data?.suggestions.length;
  // the tab's number is the tile's: both are the total of the one list

  const tabs: TabItem[] = [
    { key: "try", label: "Try it" },
    { key: "answers", label: "Answers", count: toApprove === undefined ? (suggestions.isError ? "?" : undefined) : toApprove > 0 ? `${toApprove} to approve` : undefined },
    { key: "confirm", label: "Left to confirm", count: left.data === undefined ? (left.isError ? "?" : undefined) : left.data.total },
    { key: "knowledge", label: "Knowledge base", count: answers.data === undefined ? (answers.isError ? "?" : undefined) : answers.data },
    { key: "where", label: "Where it's on" },
  ];
  const active = activeTabKey(tabs, pathname, tabFromParam(raw));

  return (
    <>
      <TabsStrip tabs={tabs} activeKey={active} pinnedTitle="Shopper assistant" label="Shopper assistant sections" />
      <TileGrid>
        {figure(outcomes.data?.answered, OUTCOME_LABELS.answered, OUTCOME_SOURCE.answered, ASSISTANT_CHATS_HREF)}
        {figure(outcomes.data?.handedToTeam, OUTCOME_LABELS.handedToTeam, OUTCOME_SOURCE.handedToTeam, ASSISTANT_HANDED_HREF)}
        {figure(outcomes.data?.leftToConfirm, OUTCOME_LABELS.leftToConfirm, OUTCOME_SOURCE.leftToConfirm, ASSISTANT_CONFIRM_HREF)}
      </TileGrid>
      {active === "answers" ? (
        <AnswersTab />
      ) : active === "confirm" ? (
        <UnansweredTab />
      ) : active === "knowledge" ? (
        <KnowledgeBaseTab />
      ) : active === "where" ? (
        <WhereTab />
      ) : (
        <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <CommerceAssistantPreview />
          <PoliciesCard />
        </div>
      )}
    </>
  );
}
