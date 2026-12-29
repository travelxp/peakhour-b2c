"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { LOOK_FAILED, LOOK_LIMITS_US } from "@/components/support-look/words";
import { API_BASE_URL } from "@/lib/api";
import { ticketLabel } from "@/lib/support/words";

type State = "none" | "asked" | "allowed" | "refused" | "ended";
interface Question {
  state: State;
  businessName: string;
  ticketNumber: string | null;
  ticketTitle: string;
  reason: string;
}

async function call<T>(path: string, body: object): Promise<{ data?: T; gone?: boolean; message?: string }> {
  // ★no cookies: the link is what answers, not whoever is signed in on this device
  const res = await fetch(`${API_BASE_URL}${path}`, { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const json = (await res?.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { message?: string } } | null;
  if (res?.ok && json?.data) return { data: json.data };
  return { gone: res?.status === 410 || res?.status === 409, message: json?.error?.message };
}

const AFTER: Record<Exclude<State, "asked">, (name: string) => string> = {
  allowed: (name) => `Peakhour support can look at ${name}. It ends when the ticket closes, or after 3 days. You can stop it at any time, on the ticket.`,
  refused: () => "You said no. Peakhour support can’t look, and can’t ask again on this ticket. You can still let them look, on the ticket.",
  ended: () => "This question has ended. Nobody can look because of it.",
  none: () => "This question has ended. Nobody can look because of it.",
};

export function AnswerLook() {
  const token = useRef("");
  const [question, setQuestion] = useState<Question | null>(null);
  const [failure, setFailure] = useState<{ text: string; retry: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState(false);

  const read = useCallback(async () => {
    setFailure(null);
    const r = token.current ? await call<Question>("/v1/look-request/read", { token: token.current }) : { gone: true };
    if ("data" in r && r.data) return setQuestion(r.data);
    setFailure(r.gone ? { text: ("message" in r && r.message) || "This link doesn’t work any more. You can answer in the Dashboard, on the ticket.", retry: false } : { text: "This question could not be read just now.", retry: true });
  }, []);
  useEffect(() => {
    // kept in memory only: the address bar and the history do not hold the link's token
    if (!token.current) {
      token.current = window.location.hash.slice(1);
      window.history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the question comes from the server, once, when the page opens
    void read();
  }, [read]);

  const answer = async (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    setNotSaved(false);
    const r = await call<{ state: State }>("/v1/look-request/answer", { token: token.current, answer: yes ? "allow" : "no" });
    setBusy(false);
    if (r.data) setQuestion((q) => q && { ...q, state: r.data!.state });
    else if (r.gone) setFailure({ text: r.message ?? "This link doesn’t work any more.", retry: false });
    else setNotSaved(true);
  };

  return (
    <main className="flex min-h-[60svh] items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-3 rounded-lg border bg-card p-5 text-sm">
        {failure ? (
          <div role="alert" className="space-y-3">
            <p>{failure.text}</p>
            {failure.retry && (
              <Button size="sm" variant="outline" onClick={() => void read()}>
                Try again
              </Button>
            )}
          </div>
        ) : !question ? (
          <p role="status">Loading the question…</p>
        ) : (
          <>
            <h1 className="font-display text-lg font-semibold">Can Peakhour support look at {question.businessName}?</h1>
            {question.state === "asked" ? (
              <>
                <p>
                  It’s for ticket {ticketLabel(question.ticketNumber)}, “{question.ticketTitle}”. We want to look at: <b className="wrap-break-word">{question.reason}</b>
                </p>
                <p className="text-muted-foreground">{LOOK_LIMITS_US}</p>
                <div className="flex gap-2">
                  <Button disabled={busy} onClick={() => void answer(true)}>
                    Allow
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void answer(false)}>
                    No
                  </Button>
                </div>
                {notSaved && (
                  <p role="alert" className="text-destructive-on-tint">
                    {LOOK_FAILED}
                  </p>
                )}
              </>
            ) : (
              <p role="status">{AFTER[question.state](question.businessName)}</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
