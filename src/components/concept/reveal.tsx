"use client";

import { useEffect } from "react";

/**
 * Scroll reveal for `.rv` blocks. Nothing is hidden until this runs, and only blocks below the fold are, so no-JS
 * visitors and the first screen never flash. Reduced motion shows everything at once.
 */
export function RevealObserver() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const els = [...document.querySelectorAll<HTMLElement>(".cx .rv")].filter(
      (el) => el.getBoundingClientRect().top > window.innerHeight * 0.92,
    );
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("on");
            io.unobserve(e.target);
          }
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    els.forEach((el) => {
      el.classList.add("pre");
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return null;
}
