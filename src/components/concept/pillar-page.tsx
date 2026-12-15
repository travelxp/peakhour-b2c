import Link from "next/link";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import type { HubContent } from "@/components/marketing/seo/content-types";
import { hubChildren, hubLimits } from "@/components/marketing/seo/templates";
import { statusMeta } from "@/components/marketing/seo/status-meta";
import { pathFor } from "@/lib/seo/resolve";
import { breadcrumbListLd, faqPageLd } from "@/lib/seo/structured-data";
import type { PageRecord, ReleaseStatus } from "@/lib/seo/types";
import { ConceptFaq } from "./faq";
import { Cimg, PILLARS } from "./img";
import { MOCKS } from "./pillar-mocks";
import type { PillarConcept, PillarConnector, PillarStatus } from "./pillar-keys";
import { ConceptRoot } from "./root";

/** Where each pillar sits on the team ring (percent of the box), in the artifact's order. */
const RING: Record<string, [number, number]> = {
  commerce: [50, 10],
  content: [88, 40],
  growth: [74, 88],
  support: [26, 88],
  presence: [12, 40],
};

/** A chip for a status the capability records give; live shows nothing on a job, so this is for beta and soon. */
function StatusPill({ status }: { status: PillarStatus }) {
  if (status === "live") return null;
  return <span className="chip wait">{status === "beta" ? "Beta" : "Coming soon"}</span>;
}

/** The chip a card of the status band shows, with the same words the rest of the site uses (Live, Beta, Coming soon). */
function HubChip({ status }: { status: ReleaseStatus }) {
  const m = statusMeta(status);
  return <span className={m.tone === "ok" ? "chip ok" : m.tone === "warn" ? "chip wait" : "chip"}>{m.label}</span>;
}

/** What the "Connects to" strip says about one connector, from the registry and the live catalog together. */
export type ConnectorState = "live" | "beta" | "soon";
export type CatalogView = { known: boolean; published: ReadonlySet<string>; badged: ReadonlySet<string> };

export function connectorState(c: PillarConnector, catalog: CatalogView): ConnectorState {
  if (c.record === "soon") return "soon";
  const badged = c.key !== undefined && catalog.badged.has(c.key);
  if (c.record === "catalog") return catalog.known && c.key !== undefined && catalog.published.has(c.key) && !badged ? "live" : "soon";
  if (badged) return "soon";
  return c.record;
}

/**
 * One shared page for the five pillars, from the concept artifact: hero, the pains, three jobs with their sample screens, three
 * steps, the team ring, "Connects to", FAQ and the closing ask. Everything it says comes from a PillarConcept (the artifact's
 * words, with each status read from the capability records) and the page's HubContent (claims, limits, related links), so five
 * pages share one set of components and nothing is copied.
 */
export function ConceptPillarPage({
  page,
  hub,
  concept,
  catalog,
}: {
  page: PageRecord;
  hub: HubContent;
  concept: PillarConcept;
  catalog: CatalogView;
}) {
  const me = PILLARS.find((p) => p.key === concept.key)!;
  const others = PILLARS.filter((p) => p.key !== concept.key);
  const pricing = pathFor("pricing");
  const faqs = [...concept.faqs, ...hub.faqs];
  const limits = hubLimits(hub);
  const children = hubChildren(page, hub);
  const related = [...hub.related, ...children];
  const Hero = MOCKS[concept.jobs[0].mock];
  const wholeTeam = "Set up Commerce, Content, Growth, Support and Presence from one account.";

  return (
    <ConceptRoot>
      <JsonLd data={breadcrumbListLd(hub.crumbs)} />
      <JsonLd data={faqPageLd(faqs)} />
      <div className="ppg">
        <section className="phx" data-p={concept.key} aria-labelledby="hero-h">
          <div className="wrap pg2">
            <div>
              {hub.crumbs.length > 1 && (
                <nav className="crumbs" aria-label="Breadcrumb">
                  <ol>
                    {hub.crumbs.map((c, i) => (
                      <li key={c.href}>
                        {i === hub.crumbs.length - 1 ? (
                          <span aria-current="page">{c.label}</span>
                        ) : (
                          <Link href={c.href}>{c.label}</Link>
                        )}
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
              <p className="kick">
                {concept.kicker}
                <StatusPill status={concept.status} />
              </p>
              <h1 id="hero-h">
                {concept.h1[0]} <span className="y">{concept.h1[1]}</span>
              </h1>
              <p className="lede">{concept.lede}</p>
              {concept.statusNote && <p className="stnote">{concept.statusNote}</p>}
              <div className="cta" style={{ marginTop: 30 }}>
                <Link className="btn pk" href={page.primaryCta.href}>
                  {page.primaryCta.label}
                </Link>
                <Link className="btn ln" href={pricing}>
                  See pricing
                </Link>
              </div>
            </div>
            <div className="hv">
              <Cimg className="emo bob big" src={me.img} eager />
              <Hero />
              <p className="sample">Sample store and data</p>
            </div>
          </div>
        </section>

        <section className="band ink pains" aria-label="Sound familiar?">
          <div className="wrap">
            <p className="kick">Sound familiar?</p>
            <div className="pl">
              {concept.pains.map((p) => (
                <p className="rv" key={p}>
                  {p}
                </p>
              ))}
            </div>
            <p className="ans">That’s what {me.name} is for.</p>
          </div>
        </section>

        <section className="band" id="jobs" aria-labelledby="jobs-h">
          <div className="wrap">
            <p className="kick">What it does</p>
            <h2 id="jobs-h" style={{ marginTop: 16, maxWidth: 820 }}>
              Three jobs, done every day.
            </h2>
            {concept.jobs.map((j, i) => {
              const Mock = MOCKS[j.mock];
              return (
                <div className={`fr rv${i === 1 ? " flip" : ""}`} key={j.title}>
                  <div className="ft">
                    <span className="mono n">0{i + 1}</span>
                    <StatusPill status={j.status} />
                    <h3>{j.title}</h3>
                    <p className="o">{j.headline}</p>
                    <p className="c">{j.body}</p>
                  </div>
                  <div className="fv2">
                    <Mock />
                  </div>
                </div>
              );
            })}
            <p className="sample">Sample store and data</p>
          </div>
        </section>

        <section className="band paper" aria-labelledby="steps-h">
          <div className="wrap">
            <p className="kick">Getting started</p>
            <h2 id="steps-h" style={{ marginTop: 16 }}>
              Up and running in three steps.
            </h2>
            <div className="st3">
              {concept.steps.map((s, i) => (
                <div className="rv" key={s.title}>
                  <b>{i + 1}</b>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="band" aria-labelledby="team-h">
          <div className="wrap tw">
            <div>
              <p className="kick">With the rest of the team</p>
              <h2 id="team-h" style={{ marginTop: 16 }}>
                {me.name} never works alone.
              </h2>
              <div className="lks2">
                {concept.team.map((t) => {
                  const o = PILLARS.find((p) => p.key === t.key)!;
                  return (
                    <Link className="lk2" href={pathFor(o.key)} key={o.key}>
                      <Cimg src={o.img} />
                      <div>
                        <b>{o.name}</b>
                        <p>{t.note}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
            <div className="ring2">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                {others.concat(me).map((p) => {
                  const [x, y] = RING[p.key];
                  return (
                    <g key={p.key}>
                      <line className="base" x1="50" y1="50" x2={x} y2={y} />
                      <line className="flow" x1={x} y1={y} x2="50" y2="50" />
                    </g>
                  );
                })}
              </svg>
              <Cimg className="hub" src="e-app.webp" />
              {PILLARS.map((p) => {
                const [x, y] = RING[p.key];
                return (
                  <Link
                    key={p.key}
                    className={`nd2${p.key === concept.key ? " me" : ""}`}
                    href={pathFor(p.key)}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    aria-current={p.key === concept.key ? "page" : undefined}
                  >
                    <Cimg src={p.img} />
                    <span>{p.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <section className="band paper" aria-label="Connects to">
          <div className="wrap ib2">
            <b>Connects to</b>
            <div className="mq2">
              {concept.connects.map((c) => {
                const s = connectorState(c, catalog);
                return (
                  <span key={c.name} className={s === "soon" ? "soon" : ""}>
                    <Cimg className="lgo" src={`logos/${c.logo}.svg`} w={18} h={18} />
                    {c.name}
                    {s === "soon" ? " · soon" : s === "beta" ? " · beta" : ""}
                  </span>
                );
              })}
            </div>
            <Link className="arrow" href={pathFor("integrations.index")}>
              All integrations →
            </Link>
          </div>
        </section>

        <section className="band stat" id="today" aria-labelledby="today-h">
          <div className="wrap">
            <p className="kick">Exactly what works today</p>
            <h2 id="today-h" style={{ marginTop: 16 }}>
              What is live, in beta and coming soon.
            </h2>
            <ul className="sg">
              {hub.items.map((i) => (
                <li key={i.title}>
                  <div>
                    <h3>{i.title}</h3>
                    <HubChip status={i.status} />
                  </div>
                  <p>{i.body}</p>
                </li>
              ))}
            </ul>
            {hub.platforms.length > 0 && (
              <>
                <h3 className="sub">{hub.platformsTitle ?? "Where it runs"}</h3>
                <ul className="sg">
                  {hub.platforms.map((p) => (
                    <li key={p.surface}>
                      <div>
                        <h3>{p.label}</h3>
                        <HubChip status={p.status} />
                      </div>
                      <p>{p.body}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="sub">{hub.controlTitle ?? "You stay in charge"}</h3>
            <ul className="pl2">
              {hub.control.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            {limits.length > 0 && (
              <>
                <h3 className="sub">What it does not do</h3>
                <ul className="pl2">
                  {limits.map((l) => (
                    <li key={l.text}>
                      <b>{l.title}: </b>
                      {l.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <ConceptFaq kicker={`${me.name} questions`} title="Before you start." faqs={faqs} />

        {related.length > 0 && (
          <section className="band paper" aria-labelledby="related-h">
            <div className="wrap">
              <p className="kick">Related</p>
              <h2 id="related-h" style={{ marginTop: 16, marginBottom: 32 }}>
                Related pages.
              </h2>
              <ul className="rel">
                {related.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                    {l.note && <p>{l.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="fin2" aria-labelledby="start-h">
          <div className="wrap">
            <h2 id="start-h">Your next peak hour is already on its way.</h2>
            <div className="jf">
              <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>Set up the whole team</p>
              <p className="fine" style={{ marginTop: -6 }}>
                {wholeTeam}
              </p>
              <Link className="btn pk" href={page.primaryCta.href}>
                {page.primaryCta.label}
              </Link>
              <Link className="btn ln" href={pricing}>
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </div>
    </ConceptRoot>
  );
}
