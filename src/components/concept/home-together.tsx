import { Cimg } from "./img";

/**
 * "One thing changes. Every channel knows." One event, four places it lands: on the left what separate tools do, on the
 * right what Peakhour does with one shared picture. Static, sample data (labelled below the diagram). The marks are
 * decorative: each row's text already says which side it is, and the column heads name the sides.
 */
const ROWS = [
  { logo: "logos/meta.svg", alt: "Meta Ads", label: "Ads", bad: <>Still spending <b className="mono">₹1,500</b> a day on the trousers ad</>, good: <>Ad paused. <b className="mono">₹1,500</b> a day saved</> },
  { logo: "logos/tiktok.svg", alt: "TikTok", label: "Saturday’s post", bad: <>Still features the trousers</>, good: <>Swapped to the taupe bag, which is in stock</> },
  { logo: "logos/whatsapp.svg", alt: "WhatsApp Business", label: "Shopper chat", bad: <>Tells a shopper they’re in stock</>, good: <>“Sold out, back on 20 Dec. This bag goes with your shirt.”</> },
  { logo: "logos/shopify.svg", alt: "Shopify", label: "Smart Rail", bad: <>Still suggests the trousers with the shirt</>, good: <>Now suggests the bag instead</> },
];

export function HomeTogether() {
  return (
    <div className="sp">
      <div className="sh3">
        <span className="hd-bad">Separate tools</span>
        <span />
        <span className="hd-good">With Peakhour</span>
      </div>
      <div className="ev rv">
        <span className="evi">
          <Cimg className="lgo" src="logos/shopify.svg" alt="" w={20} h={20} />
        </span>
        <div>
          <b>Camel trousers just sold out</b>
          <small className="mono">4:12 pm · your store</small>
        </div>
      </div>
      <div className="rows2">
        <span className="spine" aria-hidden>
          <i />
        </span>
        {ROWS.map((r) => (
          <div className="sr rv" key={r.label}>
            <div className="sx2 bad">
              <span className="mk" aria-hidden>✕</span>
              <p>{r.bad}</p>
            </div>
            <div className="sn">
              <span className="lo2">
                <Cimg className="lgo" src={r.logo} alt="" w={22} h={22} />
              </span>
              <small>{r.label}</small>
            </div>
            <div className="sx2 good">
              <span className="pipe" aria-hidden>
                <i />
              </span>
              <span className="mk" aria-hidden>✓</span>
              <p>{r.good}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
