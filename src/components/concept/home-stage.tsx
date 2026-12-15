"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "@/components/marketing/shopify/use-reduced-motion";
import { Cimg } from "./img";

/**
 * The hero's sample day at Neel & Co.: five fragments arrive one by one, then each takes a turn to glow. Still under
 * reduced motion. Sample data, labelled as such.
 */
export function HomeStage() {
  const still = useReducedMotion();
  const [shown, setShown] = useState(5);
  const [hot, setHot] = useState(-1);
  useEffect(() => {
    if (still) return;
    const timers: ReturnType<typeof setTimeout>[] = [setTimeout(() => setShown(0), 0)];
    for (let i = 0; i < 5; i++) timers.push(setTimeout(() => setShown(i + 1), 300 + i * 220));
    let k = 0;
    const iv = setInterval(() => setHot(k++ % 5), 2200);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(iv);
    };
  }, [still]);
  const f = (i: number) => `frag ui f${i + 1}${still || i < shown ? " in" : ""}${!still && hot === i ? " hot" : ""}`;
  return (
    <div className="stage" id="stage" role="group" aria-label="A day at Neel & Co., handled by Peakhour (sample)">
      <div className="core ui store">
        <div className="hd">
          <b>Neel &amp; Co.</b> · neelandco.in<span className="t">sample store</span>
        </div>
        <div className="pimg ph" style={{ borderRadius: 0 }}>
          <Cimg src="shirt.jpg" alt="Ivory satin shirt" w={600} h={660} eager />
        </div>
        <div className="bd">
          <b>Ivory satin shirt</b>
          <div className="row">
            <span className="mono">₹2,499</span>
            <span className="chip wait">4 left in M</span>
          </div>
          <div className="sz">
            <span>S</span>
            <span className="on">M</span>
            <span>L</span>
            <span>XL</span>
          </div>
        </div>
      </div>
      <div className={f(0)}>
        <Cimg className="emo" src="e-support.webp" w={60} h={73} />
        <div className="hd">
          <b>Shop assistant</b>
          <span className="t">2:14 am</span>
        </div>
        <div className="bd">
          <div className="bubble in">Is this in XL? Need it in Pune by Friday.</div>
          <div className="bubble out">Yes, XL is in stock. Order before 6 pm and it arrives Thursday.</div>
        </div>
      </div>
      <div className={f(1)}>
        <Cimg className="emo" src="e-commerce.webp" w={60} h={73} />
        <div className="hd">
          <b>WhatsApp · COD</b>
          <span className="t">7:02 am</span>
        </div>
        <div className="bd">
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span className="tick">✓</span>
            <span>
              Order <span className="mono">#1042</span> · cash on delivery · <span className="mono">₹2,499</span>
            </span>
          </div>
          <span className="chip ok">Confirmed by the shopper</span>
        </div>
      </div>
      <div className={f(2)}>
        <Cimg className="emo" src="e-content.webp" w={60} h={73} />
        <div className="hd">
          <b>Instagram · Thursday</b>
          <span className="t">10:30 am</span>
        </div>
        <div className="bd" style={{ gridTemplateColumns: "56px 1fr", alignItems: "center" }}>
          <div className="pimg" style={{ aspectRatio: "1" }}>
            <Cimg src="pants.jpg" w={56} h={56} />
          </div>
          <div>
            <b style={{ fontWeight: 600 }}>One shirt, three ways.</b>
            <div style={{ marginTop: 6 }}>
              <span className="chip pk">Ready for your yes</span>
            </div>
          </div>
        </div>
      </div>
      <div className={f(3)}>
        <Cimg className="emo" src="e-growth.webp" w={60} h={73} />
        <div className="hd">
          <b>Meta ads</b>
          <span className="t">2:05 pm</span>
        </div>
        <div className="bd">
          <div className="adrow top">
            <span>Festive edit</span>
            <i style={{ width: "92%" }} />
            <span className="mono">4.1×</span>
          </div>
          <div className="adrow">
            <span>Winter sale</span>
            <i style={{ width: "24%" }} />
            <span className="mono">0.9×</span>
          </div>
          <div style={{ fontSize: 13 }}>
            Move <span className="mono">₹500</span> a day to “Festive edit”?
          </div>
        </div>
      </div>
      <div className={f(4)}>
        <Cimg className="emo" src="e-presence.webp" w={60} h={73} />
        <div className="hd">
          <b>Google review</b>
          <span className="t">6:40 pm</span>
        </div>
        <div className="bd">
          <div>
            <span className="stars" aria-label="5 stars">
              ★★★★★
            </span>{" "}
            “Fits perfectly. Lovely fabric.”
          </div>
          <div className="bubble in" style={{ maxWidth: "100%" }}>
            Thank you, Meera! So glad it fits. Reply drafted for you.
          </div>
        </div>
      </div>
    </div>
  );
}
