import Image from "next/image";
import { ProductTile } from "@/components/marketing/shopify/shopify-art";
import type { ProofContent } from "./content-types";

/**
 * Proof the page is about a real product: a screenshot, or the /shopify sample-store art. Anything that is not a
 * real screenshot carries a visible "Demo" or "Sample" label (Bible 11.3), so a mock-up never passes for a
 * merchant's own store. The same figure serves as hero art (in a card) and as a band further down.
 */
export function ProofStrip({ proof, className }: { proof: ProofContent; className?: string }) {
  return (
    <figure className={className ? `kit-proof ${className}` : "kit-proof"}>
      {proof.kind !== "screenshot" && (
        <div className="kit-proof-h">
          {proof.title ? <p>{proof.title}</p> : <span />}
          {proof.kind === "sample" ? <span className="kit-demo">SAMPLE STORE</span> : <span className="kit-demo">DEMO</span>}
        </div>
      )}
      {proof.image ? (
        <Image
          src={proof.image.src}
          alt={proof.image.alt}
          width={proof.image.width}
          height={proof.image.height}
          className="kit-proof-img"
        />
      ) : (
        proof.tiles && (
          <ul role="list">
            {proof.tiles.map((t) => (
              <li key={t.label}>
                <ProductTile art={t.art} tint={t.tint} className="kit-proof-tile" />
                <span className="kit-proof-l">{t.label}</span>
              </li>
            ))}
          </ul>
        )
      )}
      <figcaption>{proof.caption}</figcaption>
    </figure>
  );
}
