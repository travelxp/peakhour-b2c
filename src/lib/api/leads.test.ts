import { beforeEach, describe, expect, it, vi } from "vitest";

/** The Leads client's REQUEST SHAPES: the paths, the verbs and the bodies the api's `/v1/leads/*` routes read. */
const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, post: h.post, put: h.put }, newActionKey: () => ({ "Idempotency-Key": "click-test-0001" }) }));

const { leadsApi, LEAD_DRAFT_USE_CASE } = await import("./leads");

beforeEach(() => vi.clearAllMocks());

describe("leadsApi", () => {
  it("sends a test lead with an empty body", async () => {
    await leadsApi.testLead();
    expect(h.post).toHaveBeenCalledWith("/v1/leads/test", {});
  });
  it("assigns by user id and takes a lead back with null (not an omitted key)", async () => {
    await leadsApi.assign("l1", "u1");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/l1/assign", { userId: "u1" });
    await leadsApi.assign("l1", null);
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/l1/assign", { userId: null });
  });
  it("saves a value with PUT, and clears it with null", async () => {
    await leadsApi.setValue("l1", 1800.5);
    expect(h.put).toHaveBeenLastCalledWith("/v1/leads/l1/value", { value: 1800.5 });
    await leadsApi.setValue("l1", null);
    expect(h.put).toHaveBeenLastCalledWith("/v1/leads/l1/value", { value: null });
  });
  it("drafts on its own path and sends only the text a person wrote", async () => {
    await leadsApi.draftReply("l1");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/l1/reply/draft", {});
    await leadsApi.sendReply("l1", "Hello");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/l1/reply", { text: "Hello" }, { "Idempotency-Key": "click-test-0001" });
    await leadsApi.sendReply("l1", "Hello", "Re: your enquiry");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/l1/reply", { text: "Hello", subject: "Re: your enquiry" }, { "Idempotency-Key": "click-test-0001" });
  });
  it("reads and starts companies, leaving the domain out when there is none", async () => {
    await leadsApi.companies();
    expect(h.get).toHaveBeenCalledWith("/v1/leads/companies");
    await leadsApi.startFromCompany("Hive & Desk");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/companies/start", { name: "Hive & Desk" });
    await leadsApi.startFromCompany("Hive & Desk", "hive.example");
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/companies/start", { name: "Hive & Desk", domain: "hive.example" });
  });
  it("asks for the website form address, and prices the draft on the rate card row the api charges", async () => {
    await leadsApi.siteForm();
    expect(h.post).toHaveBeenLastCalledWith("/v1/leads/site-form", {});
    expect(LEAD_DRAFT_USE_CASE).toBe("leads.suggest_reply");
  });
});
