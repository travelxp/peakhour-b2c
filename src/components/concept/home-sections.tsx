import Link from "next/link";
import type { ReactNode } from "react";
import { StatusChip } from "@/components/marketing/seo/capability-status";
import type { HomeModule } from "@/content/pages/home";
import { PeakhourMark, PeakhourWordmark } from "@/components/shared/peakhour-logo";
import { Cimg, PILLARS } from "./img";

/** The home page's static sections, copied from the concept artifact (sample data stays labelled as a sample). */

export function SquadLinks({ className, eager }: { className: string; eager?: boolean }) {
  return (
    <div className={className} role="list" aria-label="The team">
      {PILLARS.map((p) => (
        <a key={p.key} href={`#m-${p.key}`} className="wig" role="listitem">
          <Cimg className="emo" src={p.img} w={52} eager={eager} />
          <span>{p.name}</span>
        </a>
      ))}
    </div>
  );
}

export function ProblemSection() {
  const thoughts: [string, string][] = [
    ["e-support.webp", "“I’ll reply to that DM after this order.”"],
    ["e-content.webp", "“I should post something. Anything.”"],
    ["e-growth.webp", "“Is that ad even working?”"],
    ["e-commerce.webp", "“Did the bestseller just sell out?”"],
    ["e-presence.webp", "“Did I update the Diwali hours on Google?”"],
  ];
  return (
    <section className="band ink prob" id="problem" aria-labelledby="problem-h">
      <div className="wrap g">
        <div>
          <p className="kick">A normal day</p>
          <h2 id="problem-h" style={{ marginTop: 18 }}>
            You started a business. <em>Not five different jobs.</em>
          </h2>
        </div>
        <div>
          <div className="thoughts big">
            {thoughts.map(([img, text]) => (
              <p key={text} className="rv">
                <Cimg src={img} w={36} h={44} />
                {text}
              </p>
            ))}
          </div>
          <p className="after">Every one of them is urgent. There is only one of you.</p>
          <a className="btn pk" href="#team" style={{ marginTop: 24 }}>
            Meet the team →
          </a>
        </div>
      </div>
    </section>
  );
}

function Member({
  p,
  flip,
  n,
  roleNote,
  title,
  out,
  copy,
  href,
  mod,
  sample,
  children,
}: {
  p: (typeof PILLARS)[number];
  flip?: boolean;
  n: string;
  /** Text after the number in the small line above the name ("04 · the helping hand..."). */
  roleNote?: string;
  title: string;
  out: string;
  copy: string;
  href: string;
  mod?: HomeModule;
  /** The sample label under the card, for a card that shows Neel & Co. data as if it were connected. */
  sample?: string;
  children: ReactNode;
}) {
  return (
    <article className={`mem${flip ? " flip" : ""} rv`} data-p={p.key} id={`m-${p.key}`}>
      <div className="mt">
        <Cimg className="emo bob" src={p.img} w={96} h={117} />
        <p className="role">
          {n}
          {roleNote ? ` · ${roleNote}` : ""}
        </p>
        {/* ★The pillar's name is the heading and leads the block; the creative line sits under it (feedback 2026-12-28: the five
            products read as labels under their own taglines). */}
        <div className="nm">
          <h3>{p.name}</h3>
          {mod && <StatusChip status={mod.status} />}
        </div>
        <p className="say">{title}</p>
        <p className="out">{out}</p>
        <p className="c">{copy}</p>
        {/* A module the catalog has not made live says so in its own words, under the sample. */}
        {mod && mod.status !== "live" && (
          <p className="c" style={{ marginTop: 10 }}>
            {mod.body}
          </p>
        )}
        <Link className="arrow" href={href}>
          Meet {p.name} →
        </Link>
      </div>
      <div className="md">
        {children}
        {sample && <p className="sample">{sample}</p>}
      </div>
    </article>
  );
}

export function TeamSection({ modules }: { modules: HomeModule[] }) {
  const m = (title: string) => modules.find((x) => x.title === title);
  const P = Object.fromEntries(PILLARS.map((p) => [p.key, p])) as Record<string, (typeof PILLARS)[number]>;
  const href = (t: string) => m(t)?.href ?? "/";
  return (
    <section className="band" id="team" aria-labelledby="team-h">
      <div className="wrap">
        <div className="team-h">
          <div>
            <p className="kick">Your new team</p>
            <h2 id="team-h" style={{ marginTop: 18 }}>
              Meet the team behind your next big move.
            </h2>
            <p className="lede">Five specialists who share one picture of your business. They start the day you connect your store.</p>
          </div>
          <SquadLinks className="squad" />
        </div>

        <Member p={P.commerce} n="01" title="The salesperson who never clocks out." out="Your catalogue, always shop-ready." copy="Writes and fixes product listings, keeps stock and prices right across channels, and builds “Complete the look” rails that say why." href={href("Commerce")} mod={m("Commerce")} sample="Sample catalogue">
          <div className="ui catd">
            <div className="hd">
              <Cimg src="logos/shopify.svg" w={16} h={16} style={{ width: 16 }} />
              <b>Products</b> · Neel &amp; Co.<span className="t">Peakhour is watching your catalogue</span>
            </div>
            {[
              ["shirt.jpg", "Ivory satin shirt", "₹2,499 · 4 left in M", "chip ok", "✓ Description written"],
              ["pants.jpg", "Camel wide-leg trousers", "₹2,899 · 3 left", "chip wait", "Running low · Reorder"],
              ["bag.jpg", "Taupe top-handle bag", "₹4,499 · ₹4,699 on Google", "chip no", "Price mismatch · Fix"],
              ["earrings.jpg", "Pearl drop earrings", "₹1,299 · 1 photo", "chip pk", "Add photos · Improve"],
            ].map(([img, name, sub, cls, chip]) => (
              <div className="cr" key={name}>
                <div className="pimg">
                  <Cimg src={img} w={56} h={56} />
                </div>
                <div>
                  <b>{name}</b>
                  <small className="mono">{sub}</small>
                </div>
                <span className={cls}>{chip}</span>
              </div>
            ))}
            <div className="cf2">
              <span>4 listings checked · 3 fixes drafted</span>
              <span className="btn dk sm" style={{ minHeight: 34 }}>
                Approve fixes
              </span>
            </div>
          </div>
        </Member>

        <Member p={P.content} flip n="02" title="The creative team that never runs out of ideas." out="One idea in. Every format out." copy="Plans the week from what’s selling, writes the way you write, and publishes once you say yes." href={href("Content")} mod={m("Content")}>
          <div className="fan">
            <div className="ui a">
              <div className="hd">
                <b>LinkedIn</b>
                <span className="t">Thu</span>
              </div>
              <div className="cp">
                <b>What 40 customers taught us about satin.</b>
                <br />
                <span style={{ color: "var(--ash)" }}>Lesson one: they ask if it’s see-through…</span>
              </div>
            </div>
            <div className="ui b">
              <div className="hd">
                <b>Instagram</b>
                <span className="t">Fri</span>
              </div>
              <div className="pimg">
                <Cimg src="shirt.jpg" w={240} h={192} />
              </div>
              <div className="cp">One shirt, three ways. Swipe for the third. ✨</div>
            </div>
            <div className="ui c">
              <div className="hd">
                <b>Newsletter</b>
                <span className="t">Sat</span>
              </div>
              <div className="pimg">
                <Cimg src="earrings.jpg" w={240} h={240} />
              </div>
              <div className="cp">The December edit is here.</div>
            </div>
            <span className="go btn dk sm">Approve all three</span>
          </div>
        </Member>

        <Member p={P.growth} n="03" title="The marketer who looks beyond the numbers." out="Growth with a plan. Not guesswork." copy="Builds campaigns from your goal and budget, checks them every day, and tells you why before it changes anything." href={href("Growth")} mod={m("Growth")}>
          <div className="ui plan">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ font: "600 16px var(--hf)" }}>Your campaign plan</b>
              <span className="chip">Draft</span>
            </div>
            <div className="r">
              <span>Goal</span>
              <div className="seg3">
                <em className="on">More sales</em>
                <em>New customers</em>
                <em>Win back</em>
              </div>
            </div>
            <div className="r">
              <span>Who</span>
              <div style={{ fontSize: 13.5 }}>Women 22–35 · Mumbai, Pune</div>
            </div>
            <div className="r">
              <span>Monthly</span>
              <div>
                <div className="slider">
                  <i />
                  <b />
                </div>
                <div className="mono" style={{ fontSize: 12.5, marginTop: 8 }}>
                  ₹5,000 a month
                </div>
              </div>
            </div>
            <div className="rec">
              <span>
                <b>Recommended:</b> “Festive edit” on Meta, the satin shirt first
              </span>
              <span className="btn dk sm" style={{ minHeight: 34 }}>
                Approve
              </span>
            </div>
          </div>
        </Member>

        <Member p={P.support} flip n="04" roleNote="the helping hand that’s always around" title="Answers every customer, in seconds." out="On WhatsApp and your site, in their language." copy="Replies on WhatsApp and site chat in seconds, confirms cash-on-delivery orders, and hands you only the chats that need you." href={href("Support")} mod={m("Support")}>
          <div className="ui chatd">
            <div className="bubble in">Will this come in M?</div>
            <div className="lang">
              English <b>→ हिन्दी</b> same answer, their language
            </div>
            <div className="bubble in hi" lang="hi">
              क्या यह M साइज़ में मिलेगी?
            </div>
            <div className="bubble out hi" lang="hi">
              जी हाँ, M साइज़ उपलब्ध है। ये ट्राउज़र इसके साथ बहुत अच्छे लगेंगे।
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 4 }}>
              <span className="tick">✓</span>
              <span>
                Order <span className="mono">#1043</span> confirmed on WhatsApp
              </span>
            </div>
          </div>
        </Member>

        <Member p={P.presence} n="05" title="The one who makes sure you’re seen." out="Be found. Be trusted. Stay current." copy="Keeps your Google profile right, drafts replies to every review, and tells you when you slip in search." href={href("Presence")} mod={m("Presence")} sample="Sample profile">
          <div className="pin-map" />
          <div className="ui gbp">
            <div className="hd">
              <b>Neel &amp; Co.</b> · Google Business Profile
              <span className="t">
                <span className="chip ok">Sample</span>
              </span>
            </div>
            <div className="bd">
              <div className="kv">
                <span>Category</span>
                <span>Clothing store</span>
                <span />
              </div>
              <div className="kv">
                <span>Hours</span>
                <span>
                  Mon–Sat · <span style={{ whiteSpace: "nowrap" }}>10 am – 9 pm</span>
                </span>
                <span className="chip ok">Updated</span>
              </div>
              <div className="rv2">
                <span className="stars" aria-label="5 stars">
                  ★★★★★
                </span>{" "}
                <b>Meera K.</b> “Fits perfectly and arrived in two days.”
                <div className="rp">Thank you, Meera! So glad it fits. See you again soon. Team Neel</div>
                <div className="ac">
                  <span className="chip">Edit</span>
                  <span className="chip pk">Approve</span>
                </div>
              </div>
            </div>
          </div>
        </Member>
      </div>
    </section>
  );
}

export function PocketSection() {
  return (
    <section className="band ink" id="pocket" aria-labelledby="pocket-h">
      <div className="wrap">
        <div style={{ textAlign: "center" }}>
          <p className="kick" style={{ justifyContent: "center" }}>
            On WhatsApp
          </p>
          <h2 id="pocket-h" style={{ marginTop: 18 }}>
            Your business in your pocket.
          </h2>
          <p className="lede" style={{ margin: "20px auto 0" }}>
            Ask what needs you next. Approve with one reply. Anything that spends money waits for your CONFIRM.
          </p>
        </div>
        <div className="pk-g">
          <div className="legend">
            <div className="lg rv" style={{ ["--c" as string]: "var(--peak)" }}>
              <b><i />For you</b>
              <p>Updates, summaries and alerts about your business.</p>
              <em>“What needs my attention next?”</em>
            </div>
            <div className="lg rv" style={{ ["--c" as string]: "var(--wa-green)" }}>
              <b><i />Needs your yes</b>
              <p>Posts, replies and offers wait for one tap.</p>
              <em>Approve · Skip</em>
            </div>
          </div>
          <div className="phone" role="img" aria-label="A sample WhatsApp chat with Peakhour: the owner asks what needs attention, approves a post, and replies CONFIRM before an ad spends money.">
            <div className="s" aria-hidden>
              <div className="top">
                <PeakhourMark className="size-9 shrink-0" />
                <div>
                  <PeakhourWordmark className="h-4 w-auto" decorative />
                  <small>Business account</small>
                </div>
              </div>
              <div className="msgs">
                <div className="bubble wa">What needs my attention next?<span className="t">9:02</span></div>
                <div className="bubble wi">Three things:<br />1. A bulk order for 40 shirts. Reply drafted.<br />2. Satin shirt in M is down to 4.<br />3. “Festive edit” is ready and needs your CONFIRM.<span className="t">9:02</span></div>
                <div className="bubble wi">LinkedIn post is ready: “What 40 customers taught us about satin.”<div className="act"><span className="y">Approve</span><span>Skip</span></div><span className="t">9:03</span></div>
                <div className="bubble wa">Approve<span className="t">9:04 ✓✓</span></div>
                <div className="bubble wi">An ad spends money, so I check first. Reply <span className="cf">CONFIRM</span> within 10 minutes to start “Festive edit” at <span className="mono">₹500</span>/day.<span className="t">9:05</span></div>
                <div className="bubble wa"><span className="cf">CONFIRM</span><span className="t">9:05 ✓✓</span></div>
              </div>
            </div>
          </div>
          <div className="legend">
            <div className="lg rv" style={{ ["--c" as string]: "var(--c-support)" }}>
              <b><i />For your shoppers</b>
              <p>A separate assistant answers customers on your business number.</p>
              <em>“Is COD available in Pune?”</em>
            </div>
            <div className="lg rv" style={{ ["--c" as string]: "var(--c-commerce)" }}>
              <b><i />Automatic</b>
              <p>Order messages, like COD confirmations, go out on their own.</p>
              <em>Order #1042 · Confirm or cancel</em>
            </div>
          </div>
        </div>
        <p className="sample" style={{ textAlign: "center" }}>Sample conversation, as shown in our launch film</p>
      </div>
    </section>
  );
}

/** The Shopify teaser: the store jobs the artifact lists, as the artifact lists them. */
const SHOP_LINES: [string, string][] = [
  ["e-support.webp", "A shopping assistant that knows your stock"],
  ["e-commerce.webp", "Smart Rails that say why"],
  ["e-content.webp", "Catalogue checks with fixes drafted"],
  ["logos/whatsapp.svg", "COD orders confirmed on WhatsApp"],
];

export function ShopifyTeaser({ shopifyHref }: { shopifyHref: string }) {
  return (
    <section className="band paper" id="shopify" aria-labelledby="shopify-h">
      <div className="wrap shp">
        <div>
          <p className="kick">Peakhour for Shopify</p>
          <h2 id="shopify-h" style={{ marginTop: 18 }}>
            On Shopify? Peakhour works inside your store too.
          </h2>
          <p className="lede">Store jobs on top of everything above. Try each one first on the Shopify page.</p>
          <ul className="shl">
            {SHOP_LINES.map(([img, text]) => (
              <li key={text}>
                {img.startsWith("logos/") ? <Cimg src={img} w={30} h={30} /> : <Cimg src={img} w={30} h={36} />}
                {text}
              </li>
            ))}
          </ul>
          <div className="cta" style={{ marginTop: 32 }}>
            <Link className="btn dk" href={shopifyHref}>
              Explore Peakhour for Shopify
            </Link>
          </div>
        </div>
        <div className="ui mini2">
          <div className="bar">
            <i />
            <i />
            <i />
            <span>neelandco.in · sample store</span>
          </div>
          <div className="bd2">
            <div className="pimg">
              <Cimg src="shirt.jpg" alt="Ivory satin shirt" w={530} h={662} />
            </div>
            <div>
              <b className="pn">Ivory satin shirt</b>
              <p className="mono" style={{ marginTop: 6, fontSize: 17 }}>₹2,499</p>
              <div className="qb">
                “Is this in XL? I need it in Pune by Friday.”
                <br />
                Yes, XL is in stock. Order before 6 PM and it arrives Thursday.
                <small>Answered from your catalogue in 2 s</small>
              </div>
              <div className="rl3">
                {[
                  ["pants.jpg", "Bought together"],
                  ["bag.jpg", "Bought together"],
                  ["earrings.jpg", "Most added at checkout"],
                ].map(([img, label], i) => (
                  <div key={i}>
                    <div className="pimg">
                      <Cimg src={img} w={130} h={130} />
                    </div>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
