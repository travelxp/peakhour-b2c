"use client";

import { useState } from "react";
import { PeakhourMark } from "@/components/shared/peakhour-logo";
import { Cimg } from "./img";

type Row = { id: string; logo: string; logoAlt: string; title: string; src: string; img: string; role: string; action: string; confirm?: boolean; done?: boolean };
const ROWS: Row[] = [
  { id: "wa", logo: "logos/whatsapp.svg", logoAlt: "WhatsApp Business", title: "Bulk order for 40 shirts. Reply drafted.", src: "WhatsApp Business", img: "e-support.webp", role: "Support", action: "Review" },
  { id: "meta", logo: "logos/meta.svg", logoAlt: "Meta Ads", title: "“Festive edit” ready at ₹500 a day", src: "Meta Ads", img: "e-growth.webp", role: "Growth", action: "CONFIRM", confirm: true },
  { id: "tt", logo: "logos/tiktok.svg", logoAlt: "TikTok", title: "3 posts for the ivory edit", src: "TikTok", img: "e-content.webp", role: "Content", action: "Approve" },
  { id: "shop", logo: "logos/shopify.svg", logoAlt: "Shopify", title: "Camel trousers down to 3", src: "Shopify", img: "e-commerce.webp", role: "Commerce", action: "Reorder" },
  { id: "gbp", logo: "logos/gbp.svg", logoAlt: "Google Business Profile", title: "New 5★ review from Meera. Reply drafted.", src: "Google Business Profile", img: "e-presence.webp", role: "Presence", action: "Approve" },
  { id: "fb", logo: "logos/facebook.svg", logoAlt: "Facebook Pages", title: "Weekend post published", src: "Facebook Pages", img: "e-content.webp", role: "Content", action: "", done: true },
];
const MSGS = ["Nice. Done in one tap.", "Sorted. Next one?", "That’s handled.", "Lovely. Almost there.", "All clear. Chai time ☕"];

/** The one-list demo: every button works on sample tasks, nothing is sent anywhere. */
export function HomeInbox() {
  const [filter, setFilter] = useState<"all" | "you" | "done">("all");
  const [done, setDone] = useState<Record<string, "ok" | "confirmed">>({});
  const [n, setN] = useState(0);
  const [toast, setToast] = useState("");
  const isDone = (r: Row) => r.done || !!done[r.id];
  const left = ROWS.filter((r) => !isDone(r)).length;
  const act = (r: Row) => {
    setDone((d) => ({ ...d, [r.id]: r.confirm ? "confirmed" : "ok" }));
    const k = left - 1;
    setToast(k ? MSGS[n % 4] : MSGS[4]);
    setN(n + 1);
  };
  return (
    <div className="ibx">
      <div className="ui dash">
        <div className="hd">
          <PeakhourMark className="size-[18px]" />
          <b>Today</b> · Neel &amp; Co.
          <span className="t">{left ? `${left} need${left === 1 ? "s" : ""} you` : "All caught up"}</span>
        </div>
        <div className="dtabs" role="group" aria-label="Filter">
          {(["all", "you", "done"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "you" ? "Needs you" : "Done"}
            </button>
          ))}
        </div>
        <div className="rows">
          {ROWS.map((r) => {
            const d = isDone(r);
            const hide = !(filter === "all" || (filter === "done" ? d : !d));
            return (
              <div key={r.id} className={`ir${d ? " dn" : ""}${hide ? " hide" : ""}`}>
                <Cimg className="lgo" src={r.logo} alt={r.logoAlt} w={22} h={22} />
                <div className="it2">
                  <b>{r.title}</b>
                  <small>
                    {r.src} · <Cimg src={r.img} w={14} h={14} />
                    {r.role}
                  </small>
                </div>
                {d ? (
                  <span className="chip ok">{done[r.id] === "confirmed" ? "✓ Confirmed" : "✓ Done"}</span>
                ) : (
                  <button type="button" className={`btn sm ${r.confirm ? "pk" : "dk"}`} onClick={() => act(r)}>
                    {r.action}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="toast" role="status">
          {toast}
        </p>
      </div>
    </div>
  );
}
