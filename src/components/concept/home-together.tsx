"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/marketing/shopify/use-reduced-motion";
import { Cimg } from "./img";

const FEED = [
  { k: "commerce", img: "e-commerce.webp", b: "Commerce noticed", p: "Camel trousers are down to 3.", t: "4:12 pm" },
  { k: "growth", img: "e-growth.webp", b: "Growth paused", p: "The trousers ad. ₹1,500 a day saved.", t: "4:12 pm" },
  { k: "content", img: "e-content.webp", b: "Content swapped", p: "Saturday’s post, to the taupe bag.", t: "4:13 pm" },
  { k: "support", img: "e-support.webp", b: "Support now suggests", p: "The bag with the shirt, instead.", t: "4:13 pm" },
  { k: "you", img: "e-app.webp", b: "You", p: "Got one message. Tapped approve.", t: "4:20 pm" },
] as const;
const NODES = [
  { k: "commerce", x: 50, y: 8 },
  { k: "growth", x: 92, y: 38 },
  { k: "content", x: 76, y: 90 },
  { k: "support", x: 24, y: 90 },
  { k: "presence", x: 8, y: 38 },
] as const;
const NODE_IMG: Record<string, string> = {
  commerce: "e-commerce.webp",
  growth: "e-growth.webp",
  content: "e-content.webp",
  support: "e-support.webp",
  presence: "e-presence.webp",
};

/** One change travels across the team, then reaches you. Still (all steps shown) under reduced motion. */
export function HomeTogether() {
  const [i, setI] = useState(-1);
  const still = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (still || !ref.current) return;
    let iv: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting) {
          io.disconnect();
          setI(0);
          let n = 0;
          iv = setInterval(() => setI((n = (n + 1) % (FEED.length + 1))), 1800);
        }
      },
      { threshold: 0.3 },
    );
    io.observe(ref.current);
    return () => {
      io.disconnect();
      if (iv) clearInterval(iv);
    };
  }, [still]);
  const cur = !still && i >= 0 && i < FEED.length ? FEED[i].k : null;
  return (
    <div className="g">
      <div className="ring" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          {NODES.map((n) => (
            <line key={`b-${n.k}`} className="base" x1="50" y1="50" x2={n.x} y2={n.y} />
          ))}
          {NODES.map((n) => (
            <line key={n.k} className={`flow${cur === n.k ? " on" : ""}`} x1="50" y1="50" x2={n.x} y2={n.y} />
          ))}
        </svg>
        <Cimg className="hub" src="e-app.webp" w={150} h={181} />
        {NODES.map((n) => (
          <div key={n.k} className={`nd${cur === n.k ? " on" : ""}`} style={{ left: `${n.x}%`, top: `${n.y}%` }}>
            <Cimg src={NODE_IMG[n.k]} w={95} h={115} />
            <span>{n.k[0].toUpperCase() + n.k.slice(1)}</span>
          </div>
        ))}
      </div>
      <div ref={ref}>
        <div className="feed" id="feed">
          {FEED.map((f, k) => (
            <div
              key={f.k}
              className={`fe${f.k === "you" ? " you" : ""}${still ? " done" : k === i ? " on" : k < i ? " done" : ""}`}
            >
              <Cimg src={f.img} w={32} h={32} />
              <div>
                <b>{f.b}</b>
                <p>{f.p}</p>
              </div>
              <span className="t">{f.t}</span>
            </div>
          ))}
        </div>
        <p className="sample">Sample sequence</p>
      </div>
    </div>
  );
}
