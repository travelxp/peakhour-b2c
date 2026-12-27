import { describe, expect, it } from "vitest";
import { withoutJob } from "./use-do-next";
import type { DoNextWire } from "@/lib/api/do-next";

const job = (key: string, cls: "c" | "a" | "s") => ({ key, cls, level: 1 as const, pillar: "content" as const, icon: "post", title: key, since: null, due: null, href: "/", verb: "Open" });
const data = (): DoNextWire => ({ jobs: [job("c:a:1", "c"), job("a:b:2", "a"), job("s:c:3", "s")], total: 2, failed: [], hidden: { later: 0, ignored: 0 }, generatedAt: "" });

describe("withoutJob (Do later and Ignore, optimistic)", () => {
  it("drops the job and the header count together for a job the header counts", () => {
    const d = withoutJob(data(), "c:a:1");
    expect(d.jobs.map((j) => j.key)).toEqual(["a:b:2", "s:c:3"]);
    expect(d.total).toBe(1);
  });
  it("leaves the count alone for a suggestion, and never goes below 0 or invents a number for a null total", () => {
    expect(withoutJob(data(), "s:c:3").total).toBe(2);
    expect(withoutJob({ ...data(), total: null }, "c:a:1").total).toBeNull();
  });
  it("ignores a key it does not hold", () => expect(withoutJob(data(), "c:x:9")).toEqual(data()));
});
