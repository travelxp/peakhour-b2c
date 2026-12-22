"use client";

import Link from "next/link";
import { useState } from "react";
import { Cimg } from "./img";
import { HUB_FILTERS, type HubItem } from "./integrations-data";

const PILLAR_IMG: Record<string, string> = {
  commerce: "e-commerce.webp",
  content: "e-content.webp",
  growth: "e-growth.webp",
  support: "e-support.webp",
  presence: "e-presence.webp",
};

const CHIP: Record<HubItem["status"], { cls: string; label: string }> = {
  live: { cls: "chip ok", label: "Live" },
  beta: { cls: "chip wait", label: "Beta" },
  soon: { cls: "chip", label: "Coming soon" },
};

/**
 * The filterable grid. All cards are in the server HTML (without script every filter shows everything); the buttons
 * only hide cards. "Live now" is anything a merchant can connect today, beta included, with its Beta chip.
 */
export function IntegrationsGrid({ items, icons }: { items: HubItem[]; icons: Record<string, React.ReactNode> }) {
  const [f, setF] = useState("all");
  const shown = (i: HubItem) =>
    f === "all" || (f === "live" ? i.status !== "soon" : f === "soon" ? i.status === "soon" : i.pillars.includes(f as HubItem["pillars"][number]));
  const count = items.filter(shown).length;
  return (
    <>
      <div className="flt" role="group" aria-label="Filter">
        {HUB_FILTERS.map((b) => (
          <button key={b.id} type="button" aria-pressed={f === b.id} onClick={() => setF(b.id)}>
            {b.label}
          </button>
        ))}
      </div>
      <p className="sr-only" role="status">
        {count} {count === 1 ? "integration" : "integrations"} shown
      </p>
      <div className="ig">
        {items.map((i) => (
          <div key={i.id} className="it" hidden={!shown(i)}>
            <div className="ih">
              <span className="lo">
                {i.logo ? <Cimg src={`logos/${i.logo}.svg`} w={26} h={26} /> : <span aria-hidden>{icons[i.id]}</span>}
              </span>
              <span className={CHIP[i.status].cls}>{CHIP[i.status].label}</span>
            </div>
            <h2>{i.name}</h2>
            {i.category && <p className="c">{i.category}</p>}
            {i.blurb && <p>{i.blurb}</p>}
            {i.href && (
              <Link className="more" href={i.href}>
                What it does<span className="sr-only"> for {i.name}</span>
              </Link>
            )}
            {i.pillars.length > 0 && (
              <div className="pe">
                {i.pillars.map((p) => (
                  <Cimg key={p} src={PILLAR_IMG[p]} alt={p} h={28} w={28} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {count === 0 && <p className="none">Nothing here yet.</p>}
    </>
  );
}
