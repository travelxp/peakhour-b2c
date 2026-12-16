import type { ReactNode } from "react";

/** The concept FAQ: native <details>, every answer in the server HTML. The first opens. */
export function ConceptFaq({
  id = "faq",
  kicker,
  title,
  lede,
  faqs,
  questionHeading = false,
}: {
  id?: string;
  kicker: string;
  title: string;
  lede?: ReactNode;
  /** Wrap each question in an h3 inside its summary (keeps the page outline of the SEO templates). */
  questionHeading?: boolean;
  faqs: { q: string; a: string; link?: { href: string; label: string } }[];
}) {
  return (
    <section id={id} className="band" aria-labelledby={`${id}-h`}>
      <div className="wrap faq">
        <div>
          <p className="kick">{kicker}</p>
          <h2 id={`${id}-h`} style={{ marginTop: 18 }}>
            {title}
          </h2>
          {lede && <p className="lede">{lede}</p>}
        </div>
        <div>
          {faqs.map((f, i) => (
            <details key={f.q} open={i === 0}>
              <summary>{questionHeading ? <h3>{f.q}</h3> : f.q}</summary>
              <p>
                {f.a}
                {f.link && (
                  <>
                    {" "}
                    <a href={f.link.href} style={{ textDecoration: "underline" }}>
                      {f.link.label}
                    </a>
                    .
                  </>
                )}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
