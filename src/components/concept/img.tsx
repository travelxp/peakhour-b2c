/* eslint-disable @next/next/no-img-element -- small fixed artwork served from /public/concept; next/image adds nothing here */
import type { CSSProperties } from "react";

/** Artwork from public/concept. Decorative unless `alt` is given. */
export function Cimg({
  src,
  alt = "",
  className,
  w,
  h,
  style,
  eager,
}: {
  /** "e-support.webp", "shirt.jpg" or "logos/shopify.svg" */
  src: string;
  alt?: string;
  className?: string;
  w?: number;
  h?: number;
  style?: CSSProperties;
  eager?: boolean;
}) {
  const path = src.startsWith("logos/") ? `/concept/${src}` : `/concept/img/${src}`;
  return (
    <img
      src={path}
      alt={alt}
      className={className}
      width={w}
      height={h}
      style={style}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
    />
  );
}

/** The five pillar emoji, in the order the artifact lists them. */
export const PILLARS = [
  { key: "commerce", name: "Commerce", img: "e-commerce.webp" },
  { key: "content", name: "Content", img: "e-content.webp" },
  { key: "growth", name: "Growth", img: "e-growth.webp" },
  { key: "support", name: "Support", img: "e-support.webp" },
  { key: "presence", name: "Presence", img: "e-presence.webp" },
] as const;
