/* eslint-disable @next/next/no-img-element -- small fixed artwork served from /public/concept; next/image adds nothing here */
import type { CSSProperties } from "react";

/**
 * ★The files' real pixel sizes. The browser reserves an image's box from width and height, so a wrong ratio moves the page
 * when the file arrives (the hero's five emoji each did, owner report 2026-12-28). A caller gives the width it wants; the
 * height comes from here. img.test.tsx checks this table against the files.
 */
export const IMG_SIZE: Record<string, readonly [number, number]> = {
  "e-app.webp": [496, 600],
  "e-clock.webp": [429, 469],
  "e-commerce.webp": [168, 199],
  "e-content.webp": [159, 188],
  "e-growth.webp": [123, 185],
  "e-presence.webp": [116, 162],
  "e-support.webp": [172, 170],
};

/** Product photos also come in small copies (`<name>-160.webp`, `<name>-480.webp`): a 44px thumbnail must not decode a 1000px photo mid-scroll.
 * ★For a photo, `w` is the WIDEST it is drawn at any screen size, not the desktop width: the browser picks the copy from it, and too
 * small a number looks soft. CSS sizes the box (`.pimg img` fills it), so a larger `w` moves nothing. */
export const PHOTO_WIDTH: Record<string, number> = { shirt: 1000, bag: 900, earrings: 900, pants: 900 };

function photoSources(src: string, w?: number) {
  const name = src.replace(/\.jpg$/, "");
  const full = PHOTO_WIDTH[name];
  if (!full || !w) return {};
  const base = `/concept/img/${name}`;
  return { srcSet: `${base}-160.webp 160w, ${base}-480.webp 480w, ${base}.jpg ${full}w`, sizes: `${w}px` };
}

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
  const size = IMG_SIZE[src];
  // An emoji's `h` is only a hint: its real ratio wins.
  const width = w ?? size?.[0];
  const height = size && width ? Math.round((width * size[1]) / size[0]) : h;
  return (
    <img
      {...photoSources(src, w)}
      src={path}
      alt={alt}
      className={className}
      width={width}
      height={height}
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
