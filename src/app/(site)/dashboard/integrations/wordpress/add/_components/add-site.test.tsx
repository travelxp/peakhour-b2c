// @vitest-environment jsdom
/** "Add your WordPress site" (L-5): the four drawn states, and that typing an address links nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const post = vi.fn();
const get = vi.fn();
vi.mock("@/lib/api", () => {
  class ApiError extends Error {}
  return { ApiError, api: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a) } };
});
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const role = vi.hoisted(() => ({ note: null as string | null }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => role.note }));

const { ApiError } = (await import("@/lib/api")) as unknown as { ApiError: new (m: string) => Error };
const { AddWordPressSite } = await import("./add-site");

let host: HTMLDivElement;
let root: Root;
/** Node's own `localStorage` shadows jsdom's and is unavailable without a file, so the page gets this one. */
const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() };
};
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("localStorage", memory());
  role.note = null;
  post.mockReset();
  get.mockReset();
  get.mockResolvedValue({ integrations: [] });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const open = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AddWordPressSite userId="u1" orgId="o1" businessId="b1" businessName="Marigold Home" />
      </QueryClientProvider>,
    ),
  );
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const press = (label: string) => act(async () => button(label)!.click());
const type = (value: string) =>
  act(async () => {
    const input = host.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
const remembered = () => JSON.parse(localStorage.getItem("wordpress:add-site") ?? "null");

describe("adding a WordPress site", () => {
  it("found: waits, links to the site's plugin screen, and remembers who chose what", async () => {
    post.mockResolvedValue({ found: true, address: "https://blog.example.com/uk" });
    await open();
    await type("blog.example.com/uk");
    await press("Continue");
    await settle();
    expect(post).toHaveBeenCalledWith("/v1/integrations/wordpress/probe", { address: "blog.example.com/uk" });
    expect(host.textContent).toContain("Waiting for blog.example.com/uk");
    expect(host.textContent).toContain("Keep this tab open until your site is linked.");
    expect(host.querySelector("a[target=_blank]")!.getAttribute("href")).toBe("https://blog.example.com/uk/wp-admin/plugin-install.php?s=peakhour&tab=search&type=term");
    expect(remembered()).toMatchObject({ userId: "u1", orgId: "o1", businessId: "b1", site: "blog.example.com/uk" });
    // Nothing but the check and the list read was asked: the address linked nothing.
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("not found: says so, remembers nothing until Continue anyway", async () => {
    post.mockResolvedValue({ found: false, address: "https://blog.example.com" });
    await open();
    await type("blog.example.com");
    await press("Continue");
    expect(host.textContent).toContain("We couldn't find WordPress at this address");
    expect(remembered()).toBeNull();
    await press("Continue anyway");
    expect(host.textContent).toContain("Waiting for blog.example.com");
  });

  it("★a check that could not run is its own sentence, never not found", async () => {
    post.mockRejectedValue(new ApiError("Too many checks. Wait a minute and try again."));
    await open();
    await type("blog.example.com");
    await press("Continue");
    expect(host.textContent).toContain("Too many checks.");
    expect(host.textContent).not.toContain("couldn't find WordPress");
  });

  it("connected once the business's list holds the site", async () => {
    post.mockResolvedValue({ found: true, address: "https://www.blog.example.com" });
    get.mockResolvedValue({ integrations: [{ provider: "wordpress", connected: true, account: { externalId: "blog.example.com" } }] });
    await open();
    await type("www.blog.example.com");
    await press("Continue");
    await settle();
    expect(host.textContent).toContain("blog.example.com is connected");
    expect(host.textContent).toContain("Linked to Marigold Home.");
  });

  it("another site of the business does not count", async () => {
    post.mockResolvedValue({ found: true, address: "https://blog.example.com" });
    get.mockResolvedValue({ integrations: [{ provider: "wordpress", connected: true, account: { externalId: "other.example.com" } }] });
    await open();
    await type("blog.example.com");
    await press("Continue");
    await settle();
    expect(host.textContent).toContain("Waiting for blog.example.com");
  });

  it("a list that cannot be read says so while waiting", async () => {
    post.mockResolvedValue({ found: true, address: "https://blog.example.com" });
    get.mockRejectedValue(new Error("down"));
    await open();
    await type("blog.example.com");
    await press("Continue");
    await settle();
    expect(host.textContent).toContain("We couldn't check just now.");
  });

  it("an editor is told who can, and cannot continue", async () => {
    role.note = "Only an owner or admin can add a website.";
    await open();
    await type("blog.example.com");
    expect(host.textContent).toContain(role.note);
    expect(button("Continue")!.disabled).toBe(true);
  });
});
