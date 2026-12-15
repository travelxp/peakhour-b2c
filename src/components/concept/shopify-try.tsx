"use client";

import { useEffect, useRef, useState } from "react";
import { Cimg } from "./img";

/**
 * "Try it on a sample store": six hands-on demos on the made-up Neel & Co. store, ported from the concept's shop.js.
 * The first four are jobs the app does today (assistant, Smart Rails, catalogue health, COD confirmation). "Win back a
 * cart" and "The Brief" are in the artifact but have no capability record, so their tabs and panels say "Coming soon".
 * Nothing is sent anywhere. Sample data, labelled as a sample.
 */
export type TryKey = "ask" | "rails" | "catalog" | "cod" | "cart" | "brief";
export const TRY_EVENT = "cx:try";

const RAIL = [
  ["pants", "Camel wide-leg trousers", "₹2,899", "Bought with this shirt in 41% of orders"],
  ["bag", "Taupe top-handle bag", "₹4,499", "Trending in Pune this week"],
  ["earrings", "Pearl drop earrings", "₹1,299", "Most added at checkout with satin"],
] as const;
const QA = [
  ["Is the satin shirt in XL?", "Yes, 4 left in XL. It’s a relaxed fit, so most people take their usual size."],
  ["Can it reach Pune by Friday?", "Yes. Order before 6 pm today and it arrives on Thursday."],
  ["Is it see-through?", "No. It’s a heavy satin, opaque in daylight. Cold hand wash or dry clean."],
  ["What goes with it?", "Most shoppers pair it with the camel wide-leg trousers, ₹2,899. Shall I add them?"],
] as const;
const ISS = [
  ["Size chart missing on 12 shirts", "Shoppers ask about fit 3× more without it", "Add drafted chart"],
  ["3 products have one photo", "Pages with more photos sell better", "Request photos"],
  ["Bag price differs on Google", "Google says ₹4,699, store says ₹4,499", "Sync to ₹4,499"],
] as const;
const BRIEF = [
  ["Commerce", "23 orders overnight, ₹41,800. Satin shirt in M down to 6.", "Restock 40"],
  ["Support", "41 messages. 39 answered, 2 need you.", "Open the 2"],
  ["Content", "Thursday’s newsletter is drafted.", "Review draft"],
  ["Growth", "“Festive edit” is your best ad at 4.1× return.", "Add ₹500/day"],
  ["Presence", "New 2-star review. Reply drafted.", "Send reply"],
] as const;
/** The artifact's two jobs that no capability record backs yet: shown, and labelled. */
export const SOON_TRY: readonly TryKey[] = ["cart", "brief"];
const TABS: { k: TryKey; label: string; img: string }[] = [
  { k: "ask", label: "Ask the assistant", img: "e-support.webp" },
  { k: "rails", label: "See why it suggests", img: "e-commerce.webp" },
  { k: "catalog", label: "Run a catalogue check", img: "e-content.webp" },
  { k: "cod", label: "Confirm a COD order", img: "e-support.webp" },
  { k: "cart", label: "Win back a cart", img: "e-growth.webp" },
  { k: "brief", label: "Read the Brief", img: "e-app.webp" },
];
const META: Record<TryKey, { h: string; d: string; img: string }> = {
  ask: { h: "Ask the shopping assistant", d: "Pick a question a shopper would ask.", img: "e-support.webp" },
  rails: { h: "See why Smart Rails picks these", d: "Every suggestion comes with its reason.", img: "e-commerce.webp" },
  catalog: { h: "Run a catalogue check", d: "Finds what costs you sales, and drafts the fix.", img: "e-content.webp" },
  cod: { h: "Confirm a cash-on-delivery order", d: "You’re the shopper. Reply on WhatsApp.", img: "e-support.webp" },
  cart: { h: "Win back an abandoned cart", d: "Rohan left two items behind. One reminder is ready.", img: "e-growth.webp" },
  brief: { h: "Read this morning’s Brief", d: "Overnight, on one page. Try a button.", img: "e-app.webp" },
};
const COD_REPLY = ["Confirmed. It ships today. Thank you, Aditi! 🙌", "Here’s your payment link. ₹50 off when you pay now.", "Cancelled. Hope to see you again soon."];
const COD_STATUS = ["Confirmed · ready to ship", "Payment link sent", "Cancelled · restocked"];
const COD_OPTS = ["Yes, confirm", "Pay now and save ₹50", "Cancel order"];

function Ask() {
  const [q, setQ] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);
  const pick = (i: number) => {
    setQ(i);
    const a = QA[i][1];
    if (timer.current) clearInterval(timer.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setTyped(a);
    let n = 0;
    setTyped("");
    timer.current = setInterval(() => {
      n += 3;
      setTyped(a.slice(0, n));
      if (n >= a.length && timer.current) clearInterval(timer.current);
    }, 28);
  };
  const complete = q !== null && typed === QA[q][1];
  return (
    <>
      <div className="qchips">
        {QA.map((x, i) => (
          <button key={x[0]} type="button" onClick={() => pick(i)}>
            {x[0]}
          </button>
        ))}
      </div>
      <div className="log">
        {q === null ? (
          <p className="st">Pick a question above.</p>
        ) : (
          <>
            <div className="bubble in">{QA[q][0]}</div>
            <div className="bubble out">
              {typed}
              {complete && q === 3 && (
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10, background: "var(--night2)", borderRadius: 10, padding: 8 }}>
                  <Cimg src="pants.jpg" w={40} h={40} style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover" }} />
                  <span style={{ flex: 1, fontSize: 13 }}>Camel wide-leg trousers · ₹2,899</span>
                  <span style={{ color: "var(--peak)", fontWeight: 600, fontSize: 13 }}>Add</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Rails() {
  return (
    <>
      <div style={{ marginTop: 14 }}>
        {RAIL.map(([img, n, p, w]) => (
          <div className="srow" key={n}>
            <div className="pimg">
              <Cimg src={`${img}.jpg`} w={48} h={48} />
            </div>
            <div>
              <b>{n}</b>
              <small>{w}</small>
            </div>
            <span className="mono" style={{ fontSize: 13 }}>{p}</span>
          </div>
        ))}
      </div>
      <p className="st">You approve the rail before it goes live.</p>
    </>
  );
}

function Catalog() {
  const [state, setState] = useState<"idle" | "run" | "done">("idle");
  const [fixed, setFixed] = useState<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const run = () => {
    setState("run");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = setTimeout(() => setState("done"), still ? 0 : 900);
  };
  return (
    <>
      {state !== "done" && (
        <button type="button" className="btn dk" style={{ marginTop: 20 }} disabled={state === "run"} onClick={run}>
          {state === "run" ? "Checking 128 products…" : "Run the check"}
        </button>
      )}
      {state === "done" && (
        <div style={{ marginTop: 8 }}>
          {ISS.map(([t, w, a], i) => (
            <div className="srow nb" key={t}>
              <div>
                <b>{t}</b>
                <small>{w}</small>
              </div>
              {fixed.includes(i) ? (
                <span className="chip ok">✓ Approved</span>
              ) : (
                <button type="button" className="btn dk sm" onClick={() => setFixed((f) => [...f, i])}>
                  {a}
                </button>
              )}
            </div>
          ))}
          <p className="st">3 things found. Nothing changes until you approve.</p>
        </div>
      )}
    </>
  );
}

function Cod() {
  const [o, setO] = useState<number | null>(null);
  return (
    <>
      <div className="wa2">
        <div className="bubble wi">
          Hi Aditi, thanks for your Neel &amp; Co. order <b className="mono">#4821</b>. Ivory satin shirt, size M, <b className="mono">₹2,499</b>, cash on delivery. Shall we ship it today?
        </div>
        {o === null ? (
          <div className="opts">
            {COD_OPTS.map((t, i) => (
              <button key={t} type="button" onClick={() => setO(i)}>
                {t}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="bubble wa">{COD_OPTS[o]}</div>
            <div className="bubble wi">{COD_REPLY[o]}</div>
          </>
        )}
      </div>
      <p className="st" role="status">
        Status: {o === null ? "waiting for the shopper" : <b>{COD_STATUS[o]}</b>}
      </p>
    </>
  );
}

function Cart() {
  const [s, setS] = useState<"idle" | "sent" | "skipped">("idle");
  return (
    <>
      <div style={{ marginTop: 12 }}>
        {[
          ["shirt", "Ivory satin shirt, M", "₹2,499"],
          ["earrings", "Pearl drop earrings", "₹1,299"],
        ].map(([img, n, p]) => (
          <div className="srow" key={n}>
            <div className="pimg">
              <Cimg src={`${img}.jpg`} w={48} h={48} />
            </div>
            <div>
              <b>{n}</b>
            </div>
            <span className="mono">{p}</span>
          </div>
        ))}
      </div>
      <div className="wa2">
        <div className="bubble wi">Hi Rohan, your satin shirt is still waiting. Only 4 left in M. Finish your order here: neelandco.in/c/8Kx</div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        {s === "idle" && (
          <>
            <button type="button" className="btn dk sm" onClick={() => setS("sent")}>
              Approve and send
            </button>
            <button type="button" className="btn ln sm" onClick={() => setS("skipped")}>
              Not now
            </button>
          </>
        )}
        {s === "sent" && <span className="chip ok">✓ Sent to Rohan on WhatsApp</span>}
        {s === "skipped" && <span className="chip">Skipped. No message sent.</span>}
      </div>
      <p className="st">One reminder. Never twice.</p>
    </>
  );
}

function Brief() {
  const [done, setDone] = useState<number[]>([]);
  return (
    <div style={{ marginTop: 10 }}>
      {BRIEF.map(([k, v, a], i) => (
        <div className="srow nb" key={k}>
          <div>
            <small className="k">{k}</small>
            <b style={{ fontWeight: 500 }}>{v}</b>
          </div>
          {done.includes(i) ? (
            <span className="chip ok">✓ Done</span>
          ) : (
            <button type="button" className="btn ln sm" onClick={() => setDone((d) => [...d, i])}>
              {a}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function ShopifyTry() {
  const [k, setK] = useState<TryKey>("ask");
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<TryKey>).detail;
      if (TABS.some((t) => t.k === d)) setK(d);
    };
    window.addEventListener(TRY_EVENT, on);
    return () => window.removeEventListener(TRY_EVENT, on);
  }, []);
  const m = META[k];
  return (
    <>
      <div className="stabs" role="tablist" aria-label="Sample store demos">
        {TABS.map((t) => (
          <button key={t.k} type="button" role="tab" id={`tab-${t.k}`} aria-selected={k === t.k} aria-controls="pnl" onClick={() => setK(t.k)}>
            <Cimg src={t.img} w={24} h={29} />
            {t.label}
            {SOON_TRY.includes(t.k) ? " · soon" : ""}
          </button>
        ))}
      </div>
      <div className="sgrid">
        <div className="ui bro" data-k={k}>
          <div className="bar">
            <i />
            <i />
            <i />
            <span>neelandco.in/products/ivory-satin-shirt</span>
            <em>Sample store</em>
          </div>
          <div className="sth">
            <b>Neel &amp; Co.</b>
            <span>Shirts · Bags · Sale</span>
          </div>
          <div className="pp">
            <div className="pimg">
              <Cimg src="shirt.jpg" alt="Ivory satin shirt" w={300} h={375} />
            </div>
            <div className={`zone${k === "catalog" ? " lit" : ""}`}>
              <p className="mono" style={{ fontSize: 11, color: "var(--ash)" }}>NEEL &amp; CO. · WOMENSWEAR</p>
              <p className="pt">Ivory satin shirt</p>
              <p className="mono" style={{ fontSize: 18, marginTop: 6 }}>₹2,499</p>
              <div className="sz">
                <span>S</span>
                <span className="on">M</span>
                <span>L</span>
                <span>XL</span>
              </div>
              <div className="add">Add to cart</div>
              <p className="desc">Fluid satin, ruched waist, gold buttons.</p>
              <div className="ccn">Catalogue check: size chart missing. Draft ready.</div>
            </div>
          </div>
          <div className={`rail zone${k === "rails" ? " lit" : ""}`}>
            <div className="rh">
              Often bought together<em>SMART RAIL</em>
            </div>
            <div className="rg">
              {RAIL.map(([img, n, p, w]) => (
                <button key={n} type="button" className="ri" onClick={() => setK("rails")}>
                  <div className="pimg">
                    <Cimg src={`${img}.jpg`} w={100} h={100} />
                  </div>
                  <b>{n}</b>
                  <small>{p}</small>
                  <small className="why">Why: {w}</small>
                </button>
              ))}
            </div>
          </div>
          <button type="button" className={`launch zone${k === "ask" ? " lit" : ""}`} onClick={() => setK("ask")}>
            <Cimg src="e-support.webp" w={26} h={32} />
            Ask Neel &amp; Co.
          </button>
        </div>
        <div className="ui pnl" id="pnl" role="tabpanel" aria-labelledby={`tab-${k}`} aria-live="polite">
          <div className="phd">
            <Cimg src={m.img} w={56} h={68} />
            <div>
              <h3>
                {m.h}
                {SOON_TRY.includes(k) && <span className="chip wait" style={{ marginLeft: 10, verticalAlign: "middle" }}>Coming soon</span>}
              </h3>
              <p className="pd">{m.d}</p>
            </div>
          </div>
          {k === "ask" && <Ask />}
          {k === "rails" && <Rails />}
          {k === "catalog" && <Catalog />}
          {k === "cod" && <Cod />}
          {k === "cart" && <Cart />}
          {k === "brief" && <Brief />}
        </div>
      </div>
    </>
  );
}

/** "Try it →" on a job card: opens that demo and scrolls to it. */
export function TryButton({ k }: { k: TryKey }) {
  return (
    <button
      type="button"
      className="arrow tryit"
      onClick={() => {
        window.dispatchEvent(new CustomEvent(TRY_EVENT, { detail: k }));
        document.getElementById("try")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }}
    >
      Try it →
    </button>
  );
}
