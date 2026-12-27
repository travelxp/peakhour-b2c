"use client";

import { useState } from "react";
import { Cimg } from "./img";
import { SITE_VIDEOS, gumletEmbedUrl, type SiteVideoKey } from "@/content/videos";

/**
 * A Gumlet video by registry key (src/content/videos.ts). The poster shows first and the player mounts only on click,
 * so nothing loads from Gumlet until the visitor asks for it (no autoplay on page load). The site CSP already allows
 * `frame-src https:` (middleware.ts). An entry whose id fails validation shows the poster and no button: never a
 * broken iframe.
 */
export function SiteVideo({ name }: { name: SiteVideoKey }) {
  const video = SITE_VIDEOS[name];
  const [playing, setPlaying] = useState(false);
  const src = gumletEmbedUrl(video.gumletId);
  return (
    <div className="ph-film" data-film-slot>
      {playing && src ? (
        <iframe
          src={src}
          title={video.title}
          loading="lazy"
          referrerPolicy="origin"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={{ border: "none", position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      ) : (
        <>
          <Cimg src={video.poster} alt={video.posterAlt} className="poster" w={1280} h={720} />
          {src && (
            <button type="button" className="pbtn" onClick={() => setPlaying(true)} aria-label={video.playLabel}>
              <span>▶ {video.playLabel}</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
