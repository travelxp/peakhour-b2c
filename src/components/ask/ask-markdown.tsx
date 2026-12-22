"use client";

import { memo } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { isSameSitePath } from "@/lib/same-site-path";
import { askActionAllowed } from "@/lib/ask-action-links";

/**
 * An Ask answer's text as markdown: tables, lists, bold, code and links. Safe by construction: no `rehype-raw`, `skipHtml` drops any HTML the
 * model writes, images are never drawn (an image URL fetches by itself, which could carry data out), links only keep http(s), mailto and same-site paths, and every external link opens in a new tab with `noopener`.
 * Loaded on demand (see ask-markdown-lazy.tsx), so the Console's first load does not carry it.
 */

/** Links keep only http(s), mailto and same-site paths; anything else (javascript:, data:, //host) becomes an empty href and draws as text. */
export function safeUrl(url: string): string {
  const u = url.trim();
  if (u.startsWith("/")) return isSameSitePath(u) ? u : "";
  if (u.startsWith("#")) return u;
  return /^(https?:|mailto:)/i.test(u) ? u : "";
}

/**
 * SAFETY NET: a Console path the model printed as plain words ("open /dashboard/commerce/products") becomes a link, so it is never a path to type. The prompt tells the model to
 * point at the answer's buttons instead; this catches the slip. It works on the markdown TREE (text nodes only), so a path inside a link's text or address, inline code, a code
 * block (fenced with ``` or ~~~, indented, or one still open while the answer streams) is left exactly as written. A path becomes a link ONLY when it is on the action allowlist
 * (`askActionAllowed`): anything else stays plain text, so there is no link that 404s.
 */
const BARE_DASHBOARD_PATH = /\/dashboard(?:\/[A-Za-z0-9_-]+)*(?:\?[A-Za-z0-9_=&.:~%-]+)?/g;
const TRAILING_PUNCTUATION = /[.:~,;!)\]]+$/;
const SKIP = new Set(["link", "linkReference", "inlineCode", "code", "definition", "image", "imageReference", "html", "yaml"]);

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

function splitText(value: string): MdNode[] | null {
  const out: MdNode[] = [];
  let last = 0;
  for (const m of value.matchAll(BARE_DASHBOARD_PATH)) {
    const start = m.index ?? 0;
    const before = start > 0 ? value[start - 1]! : "";
    if (/[\w/.-]/.test(before)) continue;
    const path = m[0].replace(TRAILING_PUNCTUATION, "");
    // only a path on the allowlist is linked; anything else stays the words the model wrote
    if (!askActionAllowed(path)) continue;
    if (start > last) out.push({ type: "text", value: value.slice(last, start) });
    out.push({ type: "link", url: path, children: [{ type: "text", value: path }] });
    last = start + path.length;
  }
  if (out.length === 0) return null;
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

function linkPaths(node: MdNode): void {
  if (!node.children || SKIP.has(node.type)) return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    if (child.type === "text" && typeof child.value === "string") {
      next.push(...(splitText(child.value) ?? [child]));
    } else {
      linkPaths(child);
      next.push(child);
    }
  }
  node.children = next;
}

/** The remark plugin: links allowed Console paths the model wrote as plain words. */
export function remarkDashboardLinks() {
  return (tree: MdNode) => linkPaths(tree);
}

const components: Components = {
  a: ({ href, children }) =>
    href && href.startsWith("/") ? (
      <Link href={href} className="font-medium text-primary underline underline-offset-2">
        {children}
      </Link>
    ) : href ? (
      <a href={href} target={href.startsWith("/") || href.startsWith("#") ? undefined : "_blank"} rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-md border bg-background">
      <table className="w-full min-w-0 border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children, style }) => <th style={style} className="border-b bg-muted/50 px-2.5 py-1.5 text-left text-xs font-semibold">{children}</th>,
  td: ({ children, style }) => <td style={style} className="border-t px-2.5 py-1.5 align-top">{children}</td>,
  ul: ({ children }) => <ul className="my-1.5 list-disc space-y-0.5 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-0.5 pl-5">{children}</ol>,
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  h1: ({ children }) => <h3 className="mt-2 mb-1 text-base font-semibold">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-2 mb-1 text-base font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-2 mb-1 text-sm font-semibold">{children}</h4>,
  code: ({ children }) => <code className="rounded bg-background px-1 py-0.5 text-[0.8125rem]">{children}</code>,
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-md bg-background p-2.5 text-[0.8125rem]">{children}</pre>,
};

function AskMarkdownImpl({ text, className }: { text: string; className?: string }) {
  return (
    <div data-slot="ask-markdown" className={cn("min-w-0 break-words", className)}>
      <Markdown remarkPlugins={[remarkGfm, remarkDashboardLinks]} skipHtml disallowedElements={["img"]} unwrapDisallowed urlTransform={safeUrl} components={components}>
        {text}
      </Markdown>
    </div>
  );
}

/** Memoised by text: a settled answer is parsed once, not on every token of the answer after it. */
const AskMarkdown = memo(AskMarkdownImpl, (a, b) => a.text === b.text && a.className === b.className);
export default AskMarkdown;
