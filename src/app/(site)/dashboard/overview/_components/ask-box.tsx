"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IDEA_ASK_PLACEHOLDER } from "@/lib/home-v2";

/** The Ask box: opens Ask Peakhour with your words in it. It answers there, and nothing changes until you confirm. */
export function AskBox() {
  const router = useRouter();
  const [text, setText] = React.useState("");
  return (
    <form
      data-slot="ask-box"
      className="flex items-center gap-2 rounded-xl border bg-card py-2 pl-3.5 pr-2 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
      onSubmit={(e) => {
        e.preventDefault();
        const q = text.trim();
        router.push(q ? `/dashboard/ask?q=${encodeURIComponent(q)}` : "/dashboard/ask");
      }}
    >
      <Sparkles className="size-4 flex-none text-brand" aria-hidden />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Ask Peakhour"
        autoComplete="off"
        placeholder={IDEA_ASK_PLACEHOLDER}
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[0.9375rem] outline-none placeholder:text-muted-foreground"
      />
      <Button type="submit">Ask</Button>
    </form>
  );
}
