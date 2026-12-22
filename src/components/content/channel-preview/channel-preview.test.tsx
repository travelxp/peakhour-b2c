// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ChannelPreview, splitThread, type ChannelPreviewProps } from "./channel-preview";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const photo = (n: number) => ({ url: `https://cdn.example/${n}.jpg`, kind: "image" as const, alt: n === 1 ? "Hamper, front" : null });
const base: ChannelPreviewProps = { channel: "instagram", accountName: "Table Story", text: "Order by 20 Dec.\n\n#ChristmasHamper #Gifts", media: [photo(1), photo(2), photo(3)], whenLabel: "Wed 2 Dec, 7:00 pm" };
function show(p: Partial<ChannelPreviewProps>) {
  act(() => root.render(<ChannelPreview {...base} {...p} />));
  return container.querySelector<HTMLElement>("[data-slot=channel-preview]")!;
}

describe("ChannelPreview", () => {
  it("draws Instagram the way Instagram shows it: picture first, name leading the caption, dots for a carousel, hashtags coloured", () => {
    const el = show({});
    expect(el.getAttribute("aria-label")).toBe("Instagram preview");
    const kids = [...el.children];
    expect(kids[1]!.querySelector("img")).not.toBeNull(); // the picture comes before the words
    expect(el.textContent).toContain("1/3");
    expect(el.querySelector("b")!.textContent).toBe("Table Story");
    expect(el.querySelectorAll(".text-state-info-on-tint")).toHaveLength(2);
  });
  it("draws LinkedIn with the words before the picture, no dots needed for one photo, and plain header time", () => {
    const el = show({ channel: "linkedin", media: [photo(1)] });
    expect(el.getAttribute("aria-label")).toBe("LinkedIn preview");
    const img = el.querySelector("img")!;
    const words = el.querySelector("p")!;
    expect(words.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.textContent).toContain("Wed 2 Dec, 7:00 pm");
    expect(el.querySelectorAll("i")).toHaveLength(0);
  });
  it("shows a real, lazy, sized image with its alt text, and names an unnamed photo", () => {
    const el = show({});
    const img = el.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("Hamper, front");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("width")).toBeTruthy();
    expect(img.parentElement!.className).toContain("aspect-square");
  });
  it("marks a video as a Reel with its length, in the portrait shape", () => {
    const el = show({ media: [{ url: "https://cdn.example/r.mp4", kind: "video", alt: null, durationSec: 24 }] });
    expect(el.querySelector("video")!.getAttribute("aria-label")).toBe("Video for Instagram");
    expect(el.textContent).toContain("▶ Reel 0:24");
    expect(el.querySelector("video")!.parentElement!.className).toContain("aspect-[4/5]");
  });
  it("shows a link card where the app has one, and none where it doesn't", () => {
    const link = { url: "https://tablestory.in/joseph", domain: "tablestory.in", title: "Meet Joseph" };
    expect(show({ channel: "facebook", link }).textContent).toContain("Meet Joseph");
    expect(show({ channel: "instagram", link }).textContent).not.toContain("Meet Joseph");
  });
  it("splits long X text into numbered parts", () => {
    const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const el = show({ channel: "x", text, media: [] });
    expect(el.textContent).toContain("1/2");
    expect(el.textContent).toContain("2/2");
    expect(splitThread("short", 280)).toEqual(["short"]);
    expect(splitThread(text, 280).every((p) => p.length <= 280)).toBe(true);
  });
  it("falls back to a plain card for a channel it has no style for", () => {
    const el = show({ channel: "mastodon", text: "Hello #there", media: [photo(1)] });
    expect(el.getAttribute("data-channel")).toBe("mastodon");
    expect(el.getAttribute("aria-label")).toBe("mastodon preview");
    expect(el.querySelector("img")).not.toBeNull();
    expect(el.textContent).toContain("Hello #there");
    expect(el.querySelector(".text-state-info-on-tint")).toBeNull();
  });
  it("hides a hashtag only when the same whole tag is in the words", () => {
    const el = show({ text: "Order now #ChristmasHamper", hashtags: ["Christmas", "#christmashamper", "Gifts"] });
    const tagLine = [...el.querySelectorAll("p")].map((p) => p.textContent);
    expect(tagLine).toContain("#Christmas #Gifts");
  });
  it("rounds a video length to whole seconds first", () => {
    expect(show({ media: [{ url: "https://cdn.example/r.mp4", kind: "video", alt: null, durationSec: 59.7 }] }).textContent).toContain("Reel 1:00");
  });
  it("shows the first comment where the app has one", () => {
    expect(show({ firstComment: "Link: tablestory.in" }).textContent).toContain("First comment: Link: tablestory.in");
    expect(show({ channel: "x", firstComment: "Link: tablestory.in", media: [] }).textContent).not.toContain("First comment");
  });
});

describe("ChannelPreview folds long words like the app does", () => {
  const long = `${"Hampers are packed by hand and sent the same week. ".repeat(12)}Last orders 20 Dec.`;
  it("LinkedIn, Instagram and Facebook cut at their length with \"see more\", hide the hashtag line, and open on press", () => {
    for (const [channel, max] of [["linkedin", 210], ["instagram", 125], ["facebook", 477]] as const) {
      act(() => root.render(null)); // a fresh post: the open state belongs to one post
      const el = show({ channel, text: long, hashtags: ["Gifts"], media: [], fold: true });
      const more = [...el.querySelectorAll("button")].find((b) => b.textContent === "see more");
      expect(more, channel).toBeTruthy();
      expect(el.textContent).not.toContain("Last orders");
      expect(el.textContent).not.toContain("#Gifts");
      expect(el.textContent!.length).toBeLessThan(max + 120);
      act(() => more!.click());
      expect(container.textContent).toContain("Last orders 20 Dec.");
    }
  });
  it("short words, and apps that never fold (X, Threads), show whole with no button", () => {
    expect(show({ channel: "linkedin", text: "Short.", media: [], fold: true }).querySelector("button")).toBeNull();
    expect(show({ channel: "threads", text: long, media: [], fold: true }).querySelector("button")).toBeNull();
  });
  it("★folds nothing unless asked: an approver sees every word and tag (Needs your OK)", () => {
    const el = show({ channel: "linkedin", text: long, hashtags: ["Gifts"], media: [] });
    expect(el.querySelector("button")).toBeNull();
    expect(el.textContent).toContain("Last orders 20 Dec.");
    expect(el.textContent).toContain("#Gifts");
  });
  it("a different post is folded again, not left open", () => {
    const el = show({ channel: "linkedin", text: long, media: [], fold: true });
    act(() => [...el.querySelectorAll("button")].find((b) => b.textContent === "see more")!.click());
    expect(container.textContent).toContain("Last orders 20 Dec.");
    const next = show({ channel: "linkedin", text: `${long} And a second line.`, media: [], fold: true });
    expect(next.textContent).not.toContain("And a second line.");
    expect([...next.querySelectorAll("button")].some((b) => b.textContent === "see more")).toBe(true);
  });
  it("shows parts as given, numbered, without re-cutting", () => {
    const el = show({ channel: "x", text: "ignored", parts: ["One.", "Two."], media: [] });
    expect(el.textContent).toContain("1/2");
    expect(el.textContent).toContain("Two.");
  });
});

describe("ChannelPreview folds at the line limit too", () => {
  it("short lines are folded by the app's line limit before its length limit; whichever comes first wins", () => {
    const lines = ["One.", "Two.", "Three.", "Four.", "Five."].join("\n");
    const li = show({ channel: "linkedin", text: lines, media: [], fold: true });
    expect(li.textContent).toContain("Three.");
    expect(li.textContent).not.toContain("Four.");
    expect([...li.querySelectorAll("button")].some((b) => b.textContent === "see more")).toBe(true);
    act(() => root.render(null));
    const ig = show({ channel: "instagram", text: lines, media: [], fold: true });
    expect(ig.textContent).toContain("Two.");
    expect(ig.textContent).not.toContain("Three.");
  });
  it("a Hindi tag already in the words is not drawn again", () => {
    const el = show({ channel: "instagram", text: "शुभ #दिवाली", hashtags: ["दिवाली", "Gifts"], media: [] });
    expect(el.textContent!.match(/#दिवाली/g)).toHaveLength(1);
  });
});
