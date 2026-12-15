import type { ReactNode } from "react";
import { Cimg } from "./img";
import type { MockKey } from "./pillar-keys";

/*
 * The sample screens of the pillar pages (/commerce /content /growth /support /presence), from the concept artifact.
 * Every one is a picture of a sample store (Neel & Co.), never live data; the page labels the set "Sample store and data".
 * They are plain markup: the content module names the mock by key, so it stays a plain data file.
 */

const Pimg = ({ src, alt = "" }: { src: string; alt?: string }) => (
  <div className="pimg" style={{ aspectRatio: "1" }}>
    <Cimg src={src} alt={alt} />
  </div>
);

function Chat() {
  return (
    <div className="ui fw">
      <div className="hd">
        <b>Shop assistant</b> · neelandco.in<span className="t">2:14 am</span>
      </div>
      <div className="bd2c">
        <div className="bubble in">Is this in XL? Need it in Pune by Friday.</div>
        <div className="bubble out">Yes, 4 left in XL. Order before 6 pm and it arrives Thursday.</div>
        <div className="mini-p">
          <Pimg src="shirt.jpg" />
          <div>
            <b>Ivory satin shirt</b>
            <span className="mono">₹2,499</span>
          </div>
          <span className="chip pk">Add to bag</span>
        </div>
      </div>
    </div>
  );
}

function Rails() {
  const rows = [
    { img: "pants.jpg", name: "Camel trousers", price: "₹2,899", note: "Bought together in 41% of orders" },
    { img: "bag.jpg", name: "Taupe bag", price: "₹4,499", note: "Trending in Pune" },
    { img: "earrings.jpg", name: "Pearl drops", price: "₹1,299", note: "Added at checkout" },
  ];
  return (
    <div className="ui fw">
      <div className="hd">
        <b>Complete the look</b>
        <span className="t">Smart Rail</span>
      </div>
      <div className="prow" style={{ padding: 14 }}>
        {rows.map((r) => (
          <div className="pc" key={r.name}>
            <Pimg src={r.img} />
            <div>
              <b>{r.name}</b>
              <span className="mono">{r.price}</span>
              <br />
              <small>{r.note}</small>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Catalogue() {
  return (
    <div className="ui catd">
      <div className="hd">
        <b>Products</b> · Neel &amp; Co.<span className="t">Peakhour is watching your catalogue</span>
      </div>
      <div className="cr">
        <div className="pimg">
          <Cimg src="shirt.jpg" />
        </div>
        <div>
          <b>Ivory satin shirt</b>
          <small className="mono">₹2,499 · 4 left in M</small>
        </div>
        <span className="chip ok">✓ Description written</span>
      </div>
      <div className="cr">
        <div className="pimg">
          <Cimg src="pants.jpg" />
        </div>
        <div>
          <b>Camel wide-leg trousers</b>
          <small className="mono">₹2,899 · 3 left</small>
        </div>
        <span className="chip wait">Running low</span>
      </div>
      <div className="cr">
        <div className="pimg">
          <Cimg src="bag.jpg" />
        </div>
        <div>
          <b>Taupe top-handle bag</b>
          <small className="mono">₹4,499 · thin description</small>
        </div>
        <span className="chip no">Thin description · Fix</span>
      </div>
      <div className="cr">
        <div className="pimg">
          <Cimg src="earrings.jpg" />
        </div>
        <div>
          <b>Pearl drop earrings</b>
          <small className="mono">₹1,299 · 1 photo</small>
        </div>
        <span className="chip pk">Add photos · Improve</span>
      </div>
      <div className="cf2">
        <span>4 listings checked · 3 fixes drafted</span>
        <span className="btn dk sm" style={{ minHeight: 34 }}>
          Approve fixes
        </span>
      </div>
    </div>
  );
}

function Voice() {
  return (
    <div className="ui fw">
      <div className="hd">
        <b>Caption</b>
        <span className="t">
          <span className="chip ok">Learned from 24 of your posts</span>
        </span>
      </div>
      <div className="bd2c">
        <div className="vs">
          <small>Generic</small>
          <p>
            <s>✨ NEW ARRIVAL ✨ Shop the stunning satin shirt NOW!!! 🔥🔥</s>
          </p>
        </div>
        <div className="vs on">
          <small>In your voice</small>
          <p>Meet the satin shirt. Heavy enough to hold its shape, soft enough to live in. Wear it three ways →</p>
        </div>
      </div>
    </div>
  );
}

function Week() {
  const days: { d: string; logo?: string; alt?: string; text?: string }[] = [
    { d: "Mon", logo: "instagram", alt: "Instagram", text: "Satin, three ways" },
    { d: "Tue" },
    { d: "Wed", logo: "linkedin", alt: "LinkedIn", text: "What 40 customers taught us" },
    { d: "Thu", logo: "x", alt: "X", text: "Is satin see-through?" },
    { d: "Fri", logo: "beehiiv", alt: "Beehiiv", text: "The ivory edit" },
    { d: "Sat", logo: "facebook", alt: "Facebook Pages", text: "Weekend picks" },
    { d: "Sun" },
  ];
  return (
    <div className="ui fw">
      <div className="hd">
        <b>This week</b> · Neel &amp; Co.<span className="t">Draft plan</span>
      </div>
      <div className="wk">
        {days.map((x) => (
          <div key={x.d}>
            <b>{x.d}</b>
            {x.logo && (
              <span>
                <Cimg className="lgo" src={`logos/${x.logo}.svg`} alt={x.alt} />
                {x.text}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Fan() {
  return (
    <div className="mdx">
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
            <Cimg src="shirt.jpg" />
          </div>
          <div className="cp">One shirt, three ways. Swipe for the third. ✨</div>
        </div>
        <div className="ui c">
          <div className="hd">
            <b>Newsletter</b>
            <span className="t">Sat</span>
          </div>
          <div className="pimg">
            <Cimg src="earrings.jpg" />
          </div>
          <div className="cp">The December edit is here.</div>
        </div>
        <span className="go btn dk sm">Approve all three</span>
      </div>
    </div>
  );
}

function Plan() {
  return (
    <div className="mdx">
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
    </div>
  );
}

function Daily() {
  const rows = [
    { n: "Festive edit", w: "92%", v: "4.1×", chip: <span className="chip ok">Keep</span> },
    { n: "Satin shirt", w: "58%", v: "2.3×", chip: <span className="chip">Watch</span> },
    { n: "Winter sale", w: "22%", v: "0.9×", chip: <span className="chip no">Pause?</span> },
  ];
  return (
    <div className="ui fw">
      <div className="hd">
        <Cimg src="logos/meta.svg" style={{ width: 16 }} />
        <b>Campaigns today</b>
        <span className="t">8:00 am</span>
      </div>
      <div className="bd2c">
        {rows.map((r) => (
          <div className="adr" key={r.n}>
            <span>{r.n}</span>
            <i>
              <b style={{ width: r.w }} />
            </i>
            <span className="mono">{r.v}</span>
            {r.chip}
          </div>
        ))}
        <div className="bubble in" style={{ maxWidth: "100%" }}>
          Why pause “Winter sale”? It spent ₹6,200 this week for 2 orders. The festive ad does better with the same people.
        </div>
      </div>
    </div>
  );
}

function Confirm() {
  return (
    <div className="wa fw" style={{ maxWidth: 420 }}>
      <div className="bubble wi">
        An ad spends money, so I check first. Reply <span className="cf">CONFIRM</span> within 10 minutes to boost “Festive edit” at{" "}
        <span className="mono">₹500</span>/day.
      </div>
      <div className="bubble wa">
        <span className="cf">CONFIRM</span>
      </div>
      <div className="bubble wi">Done. It’s live. I’ll check it tomorrow at 8 am.</div>
    </div>
  );
}

function Convo() {
  const rows: { logo?: string; site?: boolean; q: string; chip: ReactNode }[] = [
    { logo: "whatsapp", q: "“Where is my order?”", chip: <span className="chip ok">Answered · 40 s</span> },
    { site: true, q: "“Do you ship to Dubai?”", chip: <span className="chip ok">Answered · 18 s</span> },
    { logo: "whatsapp", q: "“Can I return after 10 days?”", chip: <span className="chip ok">Answered · 25 s</span> },
    { logo: "whatsapp", q: "“Bulk order for 40 shirts?”", chip: <span className="chip wait">Needs you · reply drafted</span> },
  ];
  return (
    <div className="ui fw">
      <div className="hd">
        <b>Conversations</b> · today<span className="t">38 answered</span>
      </div>
      <div className="bd2c">
        {rows.map((r) => (
          <div className="ib" key={r.q}>
            {r.site ? <em>Site</em> : <Cimg className="lgo" src={`logos/${r.logo}.svg`} alt="WhatsApp Business" />}
            <span>{r.q}</span>
            {r.chip}
          </div>
        ))}
      </div>
    </div>
  );
}

function Hindi() {
  return (
    <div className="ui chatd fw">
      <div className="bubble in hi" lang="hi">
        क्या यह M साइज़ में मिलेगी?
      </div>
      <div className="bubble out hi" lang="hi">
        जी हाँ, M साइज़ उपलब्ध है। ये ट्राउज़र इसके साथ बहुत अच्छे लगेंगे।
      </div>
      <div className="lang">Same answer, their language</div>
    </div>
  );
}

function Cod() {
  return (
    <div className="wa fw" style={{ maxWidth: 420 }}>
      <div className="bubble wi">
        Hi Ananya! Please confirm order <b className="mono">#1042</b>: Ivory satin shirt, M, <b className="mono">₹2,499</b>, cash on delivery.
      </div>
      <div className="btns">
        <span>Confirm order</span>
        <span>Cancel</span>
      </div>
      <div className="bubble wa">Confirm order</div>
      <div className="bubble wi">Done! It ships today. 🙌</div>
    </div>
  );
}

function Gbp() {
  const rows = [
    { k: "Hours", v: "Diwali: 10 am – 11 pm", chip: <span className="chip pk">Approve</span> },
    { k: "Photos", v: "6 new from your store", chip: <span className="chip ok">Added</span> },
    { k: "Post", v: "The ivory edit is here", chip: <span className="chip pk">Approve</span> },
    { k: "Category", v: "Clothing store", chip: <span className="chip">✓</span> },
  ];
  return (
    <div className="ui gbp fw">
      <div className="hd">
        <Cimg className="lgo" src="logos/gbp.svg" alt="Google Business Profile" />
        <b>Neel &amp; Co.</b>
        <span className="t">
          <span className="chip ok">Connected</span>
        </span>
      </div>
      <div className="bd">
        {rows.map((r) => (
          <div className="kv" key={r.k}>
            <span>{r.k}</span>
            <span>{r.v}</span>
            {r.chip}
          </div>
        ))}
      </div>
    </div>
  );
}

function Reviews() {
  return (
    <div className="ui fw">
      <div className="bd2c">
        <div className="rv2 low">
          <span className="stars">★★</span>
          <span className="stars off">★★★</span> <b>Rahul S.</b> “Delivery to Pune took 9 days.”
          <div className="rp">
            Sorry, Rahul. That’s slower than it should be. We’ve changed couriers for Pune, and a 10% code is on its way to you. Team Neel
          </div>
          <div className="ac">
            <span className="chip">Edit</span>
            <span className="chip pk">Approve</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Search() {
  const rows = [
    { q: "satin shirt women pune", r: "#4", d: "▲ 3", up: true },
    { q: "neel and co", r: "#1", d: "—", up: true },
    { q: "ivory shirt online", r: "#11", d: "▼ 2", up: false },
    { q: "pearl drop earrings gold", r: "#7", d: "▲ 5", up: true },
  ];
  return (
    <div className="ui fw">
      <div className="hd">
        <Cimg className="lgo" src="logos/search-console.svg" alt="Google Search Console" />
        <b>Searches this week</b>
        <span className="t">Weekly</span>
      </div>
      <div className="bd2c">
        {rows.map((r) => (
          <div className="sq" key={r.q}>
            <span>{r.q}</span>
            <span className="mono">{r.r}</span>
            <span className={r.up ? "up" : "dn"}>{r.d}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const MOCKS: Record<MockKey, () => ReactNode> = {
  chat: Chat,
  rails: Rails,
  catalogue: Catalogue,
  voice: Voice,
  week: Week,
  fan: Fan,
  plan: Plan,
  daily: Daily,
  confirm: Confirm,
  convo: Convo,
  hindi: Hindi,
  cod: Cod,
  gbp: Gbp,
  reviews: Reviews,
  search: Search,
};
