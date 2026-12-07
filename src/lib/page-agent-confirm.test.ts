import { afterEach, describe, expect, it } from "vitest";
import { answer, askThePerson, pendingConfirms, resetConfirms, subscribeConfirms } from "./page-agent-confirm";

afterEach(() => resetConfirms());

describe("askThePerson", () => {
  it("is yes only when the person says yes, and no otherwise", async () => {
    const yes = askThePerson("Sends 120 messages");
    expect(pendingConfirms().map((p) => p.sentence)).toEqual(["Sends 120 messages"]);
    answer(pendingConfirms()[0]!.id, true);
    await expect(yes).resolves.toBe(true);
    const no = askThePerson("Starts the campaign");
    answer(pendingConfirms()[0]!.id, false);
    await expect(no).resolves.toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("asks one at a time, oldest first", async () => {
    const a = askThePerson("first");
    const b = askThePerson("second");
    expect(pendingConfirms().map((p) => p.sentence)).toEqual(["first", "second"]);
    answer(pendingConfirms()[0]!.id, true);
    await expect(a).resolves.toBe(true);
    expect(pendingConfirms().map((p) => p.sentence)).toEqual(["second"]);
    answer(pendingConfirms()[0]!.id, false);
    await expect(b).resolves.toBe(false);
  });

  it("a wait that is aborted (Stop, or the bridge's own timeout) is a no, and the question goes away", async () => {
    const c = new AbortController();
    const p = askThePerson("Sends", c.signal);
    expect(pendingConfirms()).toHaveLength(1);
    c.abort();
    await expect(p).resolves.toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("is a no at once when the turn was already stopped", async () => {
    const c = new AbortController();
    c.abort();
    await expect(askThePerson("Sends", c.signal)).resolves.toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("an answer for a question that is gone, or a second answer, changes nothing", async () => {
    const p = askThePerson("Sends");
    const { id } = pendingConfirms()[0]!;
    answer(id, true);
    answer(id, false);
    answer(9999, true);
    await expect(p).resolves.toBe(true);
  });

  it("tells subscribers when the queue changes", () => {
    let n = 0;
    const off = subscribeConfirms(() => n++);
    void askThePerson("x");
    answer(pendingConfirms()[0]!.id, false);
    off();
    void askThePerson("y");
    expect(n).toBe(2);
  });
});
