/**
 * One-off asset build for the Peaks coin in emails (public/email/peaks-coin@2x.png; owner 2026-12-28: every Peaks amount carries the Peaks icon).
 *
 * ★THE ARTWORK IS src/components/peaks/peaks-glyph.tsx, NOT REDRAWN: the gradient, ink, radius, stroke and the two paths are read from that file
 * and drawn by Chromium at the component's own size (14px, as PeaksAmount uses it). Gmail and Outlook strip SVG, so it ships as a PNG.
 * A sent email points at this file: a new design takes a new file name, never a rewrite.
 *
 * Usage, from the repo root: node scripts/build-email-peaks-coin.cjs [--force]
 */
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS build script run by node */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "public", "email", "peaks-coin@2x.png");
const SIZE = 14;

async function main() {
  if (fs.existsSync(OUT) && !process.argv.includes("--force")) throw new Error(`refusing to overwrite ${OUT}: sent emails point at it (--force)`);
  const source = fs.readFileSync(path.join(ROOT, "src", "components", "peaks", "peaks-glyph.tsx"), "utf8");
  const one = (re) => {
    const m = re.exec(source);
    if (!m) throw new Error(`peaks-glyph.tsx no longer matches ${re}`);
    return m[1];
  };
  const gradient = one(/PEAKS_GRADIENT =\s*"([^"]+)"/);
  const ink = one(/PEAKS_INK = "([^"]+)"/);
  const stroke = one(/strokeWidth=\{([\d.]+)\}/);
  const paths = [...source.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  if (paths.length !== 2) throw new Error("expected the two chevrons");
  const inner = Math.round(SIZE * Number(one(/size \* (0\.\d+)\)/)));
  const radius = Math.max(4, Math.round(SIZE * 0.28));
  const svg = `<svg width="${inner}" height="${inner}" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
  const html = `<!doctype html><body style="margin:0;background:transparent"><span id="coin" style="display:grid;place-items:center;width:${SIZE}px;height:${SIZE}px;border-radius:${radius}px;background:${gradient}">${svg}</span></body>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 40, height: 40 } });
    await page.setContent(html);
    await page.locator("#coin").screenshot({ path: OUT, omitBackground: true });
  } finally {
    await browser.close();
  }
  console.log(`${OUT}: ${fs.statSync(OUT).size} B`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
