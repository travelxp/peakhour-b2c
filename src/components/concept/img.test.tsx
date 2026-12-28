import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Cimg, IMG_SIZE, PHOTO_WIDTH } from "./img";

const DIR = join(process.cwd(), "public/concept/img");

describe("concept artwork reserves the right box", () => {
  it("lists every emoji file at its real pixel size", async () => {
    const files = readdirSync(DIR).filter((f) => f.startsWith("e-"));
    expect(Object.keys(IMG_SIZE).sort()).toEqual(files.sort());
    for (const f of files) {
      const { width, height } = await sharp(join(DIR, f)).metadata();
      expect([f, width, height]).toEqual([f, ...IMG_SIZE[f]]);
    }
  });

  it("uses the file's ratio, whatever height the caller passed", () => {
    expect(renderToStaticMarkup(<Cimg src="e-growth.webp" w={52} h={63} />)).toContain('width="52" height="78"');
  });

  it("has every small photo copy it points at", async () => {
    for (const [name, full] of Object.entries(PHOTO_WIDTH)) {
      expect((await sharp(join(DIR, `${name}.jpg`)).metadata()).width).toBe(full);
      for (const w of [160, 480]) expect(existsSync(join(DIR, `${name}-${w}.webp`))).toBe(true);
    }
    expect(renderToStaticMarkup(<Cimg src="shirt.jpg" w={44} h={44} />)).toContain('sizes="44px"');
  });
});
