// @vitest-environment jsdom
// K11: the real AI SDK `sendMessage` RESOLVES when the request fails (status "error"); `sendChecked` must still say it was not sent.
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/api", () => ({ API_BASE_URL: "https://api.test", getCsrfToken: async () => "t", newActionKey: () => ({ "Idempotency-Key": "k-12345678" }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/lib/page-agent", () => ({ isPageTool: () => false, PAGE_TOOL_LABEL: {}, runPageTool: async () => ({}) }));
const ctx = vi.hoisted(() => ({ getPageContext: () => ({ routeKey: "overview" }) }));
vi.mock("@/providers/ask-context-provider", () => ({ useAskContext: () => ctx }));

const { useAsk } = await import("./use-ask");

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

let id = "t0";
async function run(fetchImpl: () => Promise<Response>) {
  id = "t" + Math.random();
  vi.stubGlobal("fetch", vi.fn(fetchImpl));
  const held: { api?: ReturnType<typeof useAsk> } = {};
  function Probe() {
    const a = useAsk(id);
    React.useEffect(() => { held.api = a; });
    return null;
  }
  root = createRoot(document.createElement("div"));
  await act(async () => { root!.render(<Probe />); });
  let sent: boolean | undefined;
  await act(async () => { sent = await held.api!.sendChecked({ text: "hi" }); });
  return { sent, status: held.api!.status };
}

describe("sendChecked", () => {
  it("is false when the request fails even though sendMessage itself resolves", async () => {
    const r = await run(async () => new Response("nope", { status: 500 }));
    expect(r.status).toBe("error");
    expect(r.sent).toBe(false);
  });
  it("is true when the reply streams to the end", async () => {
    const sse = 'data: {"type":"start"}\n\ndata: {"type":"finish"}\n\ndata: [DONE]\n\n';
    const r = await run(async () => new Response(sse, { status: 200, headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" } }));
    expect(r.sent).toBe(true);
  });
});
