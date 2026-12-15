"use client";

import { useState } from "react";
import { Cimg } from "./img";
import { HELP_PLACEHOLDER, type HelpTopic } from "@/content/pages/help";

/** The help topics with a search box: every answer is in the server HTML, typing only hides the ones that do not match. */
export function HelpSearch({ topics }: { topics: HelpTopic[] }) {
  const [q, setQ] = useState("");
  const needle = q.toLowerCase().trim();
  const shown = topics.filter((t) => !needle || `${t.title} ${t.body} ${t.link?.lead ?? ""} ${t.link?.label ?? ""}`.toLowerCase().includes(needle));
  return (
    <>
      <label className="sr-only" htmlFor="help-search">
        Search help
      </label>
      <input id="help-search" className="hs" type="search" placeholder={HELP_PLACEHOLDER} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="hg">
        {topics.map((t) => (
          <details key={t.id} className="hi2" hidden={!shown.includes(t)}>
            <summary>
              <Cimg src={`${t.icon}.webp`} w={36} h={36} />
              {t.title}
            </summary>
            <p>
              {t.body}
              {t.link && (
                <>
                  {t.link.lead}{" "}
                  <a href={t.link.href} style={{ textDecoration: "underline" }}>
                    {t.link.label}
                  </a>
                  .
                </>
              )}
            </p>
          </details>
        ))}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {needle ? (shown.length === 0 ? "Nothing matches that yet." : `${shown.length} of ${topics.length} topics shown`) : ""}
      </p>
      {needle && shown.length === 0 && <p className="lede">Nothing matches that yet. Try another word, or talk to a person below.</p>}
    </>
  );
}
