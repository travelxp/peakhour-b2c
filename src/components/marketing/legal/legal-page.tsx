import { Children, cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { Footer } from "@/components/shared/footer";
import { Header } from "@/components/shared/header";
import { ConceptRoot } from "@/components/concept/root";

/**
 * The shared page for the legal and policy documents (privacy, terms, cookies, data deletion, data retention): Daylight,
 * the minimal header, the concept design (`.cx`: page head, reading column, contents), and a "Last updated" chip.
 *
 * ★IT NEVER TOUCHES THE LEGAL TEXT. The document arrives as `children` and is rendered as it came; this component only
 * adds `id`s to `h2`s that have none (so the table of contents can link to them) and reads the h2 text for the contents
 * list. `legal-text.test.tsx` renders each page and compares its text to a committed golden, so a word that moved or
 * changed fails the build.
 */

type Heading = { id: string; label: string };
type Node = ReactElement<{ id?: string; children?: ReactNode }>;

function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node as Node).props.children);
  return "";
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/^\d+(\.\d+)*\.?\s*/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "section"
  );
}

/** Walk host elements and fragments (a legal body is plain JSX), collecting h2s and giving each an id. */
function withHeadings(children: ReactNode, found: Heading[], used: Set<string>): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    const el = child as Node;
    if (el.type === "h2") {
      const label = textOf(el.props.children).replace(/\s+/g, " ").trim();
      let id = el.props.id;
      if (!id) {
        const base = slug(label);
        id = base;
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      }
      used.add(id);
      found.push({ id, label });
      return el.props.id ? el : cloneElement(el, { id });
    }
    if (typeof el.type === "string" || el.type === Fragment) {
      const inner = el.props.children;
      if (inner == null) return el;
      return cloneElement(el, undefined, withHeadings(inner, found, used));
    }
    return el;
  });
}

/** Every id the document already sets on an h2, so a generated id never collides with a hand-written one that comes later. */
function explicitIds(children: ReactNode, into: Set<string>) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as Node;
    if (el.type === "h2" && el.props.id) into.add(el.props.id);
    else if (typeof el.type === "string" || el.type === Fragment) explicitIds(el.props.children, into);
  });
}

export function LegalPage({
  title,
  lastUpdated,
  aboveBody,
  kicker = "Legal",
  children,
}: {
  title: string;
  /** The date only, e.g. "November 3, 2026". The chip adds the "Last updated:" label. */
  lastUpdated: string;
  /** Live content that is not part of the document (the data-deletion status). */
  aboveBody?: ReactNode;
  /** The small line above the title; "Legal" unless the page is another kind of document. */
  kicker?: string;
  children: ReactNode;
}) {
  const headings: Heading[] = [];
  const used = new Set<string>();
  explicitIds(children, used);
  const body = withHeadings(children, headings, used);
  const toc = headings.length > 1;

  return (
    <div className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col">
      <Header minimal />

      <ConceptRoot className="flex-1">
        <section className="lg-head">
          <div className="wrap">
            <p className="kick">{kicker}</p>
            <h1>{title}</h1>
            <p className="lg-stamp">Last updated: {lastUpdated}</p>
          </div>
        </section>

        <div className="lg-main">
          <div className={`wrap lg-grid${toc ? " has-toc" : ""}`}>
            {toc && (
              <>
                {/* Phone and tablet: one closed row, so the document starts straight away. */}
                <details className="lg-toc">
                  <summary>
                    On this page
                    <span aria-hidden>▾</span>
                  </summary>
                  <TocList headings={headings} />
                </details>
                {/* Desktop: a sticky rail beside the text. */}
                <nav aria-label="On this page" className="lg-rail">
                  <div className="lg-rail-in">
                    <p>On this page</p>
                    <TocList headings={headings} />
                  </div>
                </nav>
              </>
            )}

            <article className="lg-doc">
              {aboveBody}
              <div data-legal-body className="legal-body space-y-10">
                {body}
              </div>
            </article>
          </div>
        </div>
      </ConceptRoot>

      <Footer />
    </div>
  );
}

function TocList({ headings }: { headings: Heading[] }) {
  return (
    <ol className="lg-list">
      {headings.map((h) => (
        <li key={h.id}>
          <a href={`#${h.id}`}>{h.label}</a>
        </li>
      ))}
    </ol>
  );
}
