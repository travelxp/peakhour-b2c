import { api, ApiError, clearCsrfToken, getCsrfToken, API_BASE_URL } from "@/lib/api";
import type { PostFormat } from "@/lib/api/creative";

/**
 * The simple Make page's three routes (owner approved 2026-12-29, prototype `#studio-easy`). Everything else it does goes through the routes Studio already has.
 * Planning is free to the merchant; nothing here carries a price or a receipt.
 */

export interface EasyPlanProduct {
  id: string;
  title: string;
  photoUrl?: string;
  mediaId?: string;
}

export interface EasyPlan {
  ideaId?: string;
  ideaKind?: string;
  title: string;
  why: string;
  products: EasyPlanProduct[];
  scene?: string;
  line?: string;
  language: string;
  /** Absent when none is suggested, or the merchant asked for one Studio can't post to. `connected` absent = it could not be read, which is never "not connected". */
  channel?: { key: string; label: string; connected?: boolean };
  format: PostFormat;
  /** ISO; absent when no good time is known. */
  suggestedAt?: string;
  /** The merchant named this time. A plan goes back to the api exactly as it came, with any field this page does not know. */
  timeAsked?: true;
  timeZone: string;
}

export interface EasyQuestion {
  text: string;
  choices: Array<{ label: string; productId?: string }>;
}

export interface EasyPlanRequest {
  text: string;
  base?: EasyPlan;
  answer?: { productId: string };
}

export type EasyEvent =
  | { event: "step"; key: string; text: string }
  | { event: "plan"; plan: EasyPlan }
  | ({ event: "question" } & EasyQuestion)
  | { event: "error"; code: string; message: string };

/** The longest request or change the api reads. */
export const EASY_TEXT_MAX = 300;

const SUGGESTIONS = "/v1/creative/studio/easy/suggestions";
const PLAN = "/v1/creative/studio/easy/plan";

export const easyApi = {
  /** Free, no model: up to ten, best first. */
  suggestions: () => api.get<{ suggestions: EasyPlan[] }>(SUGGESTIONS),
  /** Free, no model: what the business kept before picks one preview; `previewId: null` when there is too little history, and then nothing is claimed. */
  pick: (creativeId: string) => api.get<{ previewId: string | null; why?: string }>(`/v1/creative/studio/${encodeURIComponent(creativeId)}/pick`),
  plan: streamPlan,
};

/** One `event:` / `data:` block of the stream; a data line that carries its own `event` or `type` is read too. Unreadable blocks are skipped. */
export function parseEasyBlock(block: string): EasyEvent | null {
  let name = "";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  if (data.length === 0) return null;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(data.join("\n")) as Record<string, unknown>;
  } catch {
    return null;
  }
  const event = name || String(v.event ?? v.type ?? "");
  if (event === "step" && typeof v.text === "string" && v.text) return { event, key: String(v.key ?? ""), text: v.text };
  if (event === "plan" && v.plan && typeof v.plan === "object") return { event, plan: v.plan as EasyPlan };
  if (event === "question" && typeof v.text === "string" && Array.isArray(v.choices)) return { event, text: v.text, choices: v.choices as EasyQuestion["choices"] };
  if (event === "error") return { event, code: String(v.code ?? "UNKNOWN"), message: String(v.message ?? "") };
  return null;
}

/** POST the request and hand each event over as it arrives. A refusal before the stream is thrown as an `ApiError`, as every other call does. */
export async function streamPlan(body: EasyPlanRequest, onEvent: (e: EasyEvent) => void, signal?: AbortSignal): Promise<void> {
  const send = async () => {
    const token = await getCsrfToken();
    return fetch(`${API_BASE_URL}${PLAN}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(token ? { "X-CSRF-Token": token } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  };
  const refusal = async (r: Response) => {
    const json = (await r.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: unknown } } | null;
    return new ApiError(json?.error?.code ?? "UNKNOWN", json?.error?.message ?? "Something went wrong.", r.status, undefined, json?.error?.details);
  };

  let res = await send();
  if (res.status === 401) {
    // A plain read renews the session the way every other call does; then the plan is asked once more.
    await easyApi.suggestions();
    res = await send();
  }
  if (!res.ok) {
    const err = await refusal(res);
    if (err.code !== "CSRF_INVALID" && err.code !== "CSRF_MISSING") throw err;
    clearCsrfToken();
    res = await send();
    if (!res.ok) throw await refusal(res);
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/event-stream") || !res.body) throw await refusal(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = (block: string) => {
    const e = parseEasyBlock(block);
    if (e) onEvent(e);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    blocks.forEach(flush);
  }
  if (buffer.trim()) flush(buffer);
}
