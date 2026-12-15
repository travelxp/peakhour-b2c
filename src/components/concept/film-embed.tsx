"use client";

import { useState } from "react";
import { Cimg } from "./img";

/**
 * THE FILM SLOT. The Gumlet asset id goes in ONE place: the `NEXT_PUBLIC_GUMLET_FILM_ID` environment variable
 * (set it in the Vercel project, then redeploy; it is inlined at build time). Until it is set the slot shows the poster
 * and a "2-minute film" label and loads nothing from Gumlet, so there is never a broken iframe. Once it is set, the
 * poster shows first and the player mounts only on click (no autoplay on page load; `autoplay=true` then plays at once).
 * The site CSP already allows `frame-src https:` (middleware.ts), so play.gumlet.io needs no change.
 */
/** The launch film on Gumlet (public id, not a secret). The env var overrides it, e.g. to swap the cut without a code change. */
const DEFAULT_FILM_ID = "6b20ee5c88a003d73a6ed571";
const ASSET_ID = process.env.NEXT_PUBLIC_GUMLET_FILM_ID?.trim() || DEFAULT_FILM_ID;
const ASSET_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

export function filmSrc(id: string): string | null {
  if (!ASSET_ID_PATTERN.test(id)) return null;
  return `https://play.gumlet.io/embed/${id}?autoplay=true&loop=false&background=false&disable_player_controls=false`;
}

export function FilmEmbed({ assetId = ASSET_ID }: { assetId?: string }) {
  const [playing, setPlaying] = useState(false);
  const src = filmSrc(assetId);
  return (
    <div className="ph-film" data-film-slot>
      {playing && src ? (
        <iframe
          src={src}
          title="Peakhour launch film"
          loading="lazy"
          referrerPolicy="origin"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={{ border: "none", position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      ) : (
        <>
          <Cimg src="film-poster.jpg" alt="" className="poster" w={1280} h={720} />
          {src ? (
            <button type="button" className="pbtn" onClick={() => setPlaying(true)} aria-label="Play the 2-minute film">
              <span>▶ Play the 2-minute film</span>
            </button>
          ) : (
            <>
              <div className="pbtn" aria-hidden>
                <span>2-minute film</span>
              </div>
              <p className="soon-note">The film arrives here soon.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
