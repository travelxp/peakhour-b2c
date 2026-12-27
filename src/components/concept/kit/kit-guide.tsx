import type { ReactNode } from "react";
import { KitBullets } from "./kit-facts";
import { safeHref } from "./safe-href";

export type KitArticleSection = { id: string; heading: string; paragraphs: string[]; list?: string[] };

/**
 * A long read: a sticky contents list beside the sections, each an h2 with its paragraphs and an optional list. Section ids are
 * `<prefix>-<id>`, so a contents link and a deep link point at the same anchor. `lead` is the h2 of the contents ("In this guide").
 */
export function KitGuide({
  prefix = "guide",
  lead = "In this guide",
  sections,
}: {
  prefix?: string;
  lead?: ReactNode;
  sections: KitArticleSection[];
}) {
  return (
    <section aria-labelledby={`${prefix}-h`} className="band kit-band">
      <div className="wrap kit-guide">
        <nav aria-label={typeof lead === "string" ? lead : undefined} className="kit-toc">
          <h2 id={`${prefix}-h`} className="kit-toc-h">
            {lead}
          </h2>
          <ol role="list">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={safeHref(`#${prefix}-${s.id}`)}>{s.heading}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="kit-art">
          {sections.map((s) => (
            <section key={s.id} id={`${prefix}-${s.id}`} aria-labelledby={`${prefix}-${s.id}-h`} className="kit-art-s">
              <h2 id={`${prefix}-${s.id}-h`}>{s.heading}</h2>
              {s.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {s.list && <KitBullets items={s.list} />}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
