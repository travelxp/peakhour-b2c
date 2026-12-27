import { Sparkles, Mail as MailIcon, FileText, Megaphone, Newspaper } from "lucide-react";
import { planJsonVerdict } from "@/lib/content-plan-response";

/**
 * Content format the user wants the suggestion run to produce. Drives
 * `cnt_ideas.contentFormat` on every returned idea and (once the api
 * supervisor honors it, peakhour-api PR follow-up) biases the
 * generator streams toward producing only that format. "any" lets
 * the strategist pick per idea — today's default behavior.
 *
 * Per Amendment 3 of docs/idea/multi-format-writers-and-feedback-loop.md,
 * surfacing this selector even when only newsletter has a wired writer
 * end-to-end sets the mental model correctly for the multi-platform
 * origination phase that follows.
 */
export type ContentFormatChoice = "any" | "newsletter" | "article" | "pr" | "advertorial";

export const CONTENT_FORMAT_OPTIONS: Array<{
  value: ContentFormatChoice;
  label: string;
  hint: string;
  Icon: typeof MailIcon;
}> = [
  { value: "any", label: "Let AI decide", hint: "Mix of formats based on each idea's fit", Icon: Sparkles },
  { value: "newsletter", label: "Newsletter", hint: "Email-first; subject + preview text + HTML body", Icon: MailIcon },
  { value: "article", label: "Article", hint: "Web-first long-form; SEO meta + byline", Icon: FileText },
  { value: "pr", label: "Press release", hint: "Dateline + lead + quote blocks + boilerplate", Icon: Newspaper },
  { value: "advertorial", label: "Advertorial", hint: "Sponsor attribution + FTC disclosure + CTA", Icon: Megaphone },
];

const SKILL_LABELS: Record<string, string> = {
  analyse_library: "Analysing content library",
  check_seasonality: "Checking seasonality",
  check_news: "Checking latest news",
  score_idea: "Scoring ideas",
  extract_content: "Reading articles",
  audience_insights: "Getting audience insights",
};

/** Shared SSE reader for both Get Ideas and Plan Week */
export async function readSSEStream(
  res: Response,
  onStep: (p: { step: number; label: string; hint?: string }) => void,
  onComplete: (data: { count: number; ideas: { topic: string }[] }) => void,
  onError: (msg: string) => void,
) {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/event-stream")) {
    // Non-SSE response — try to parse as JSON
    const v = planJsonVerdict(await res.json().catch(() => null), res.ok);
    if (v.kind === "complete") onComplete({ count: v.count, ideas: v.ideas });
    else if (v.kind === "error") onError(v.message);
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() || "";

    for (const raw of events) {
      const lines = raw.split("\n");
      let eventType = "";
      let data = "";
      for (const line of lines) {
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        else if (line.startsWith("data:")) data = line.slice(5).trim();
      }
      if (!data) continue;
      try {
        const parsed = JSON.parse(data);
        if (eventType === "step") {
          const toolName = parsed.tools?.[0] || "";
          onStep({ step: parsed.step, label: parsed.label || SKILL_LABELS[toolName] || toolName || `Step ${parsed.step}`, hint: parsed.hint });
        } else if (eventType === "complete") {
          onComplete({ count: parsed.count ?? 0, ideas: parsed.ideas || [] });
        } else if (eventType === "error") {
          onError(parsed.message || "Failed");
        }
      } catch { /* skip malformed */ }
    }
  }
}

