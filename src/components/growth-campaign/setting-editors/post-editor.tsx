"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { xApi } from "@/lib/api/x";
import type { PickedValue } from "@/lib/channel-settings-spec";
import { MetaPostSelect } from "../meta-post-row";
import { ChoiceSelect, EditorField, INPUT_CLS, SMALL_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/** The channel's own posts a person can put money behind: LinkedIn's boost candidates, X's recent posts. Every other channel takes a typed id. */
function usePosts(channel: string, typedOnly?: boolean) {
  const li = useQuery({ queryKey: ["setting-editor-posts", "linkedin"], enabled: channel === "linkedin" && !typedOnly, retry: false, staleTime: 60_000, queryFn: async () => (await linkedInContentApi.boostCandidates({ limit: 20 })).candidates.map((c) => ({ value: c.linkedInPostUrn, label: c.hookExcerpt || c.linkedInPostUrn })) });
  const x = useQuery({ queryKey: ["setting-editor-posts", "x"], enabled: channel === "x" && !typedOnly, retry: false, staleTime: 60_000, queryFn: async () => (await xApi.listTweets(20)).map((t) => ({ value: t.id, label: t.text.slice(0, 80) })) });
  if (typedOnly) return null;
  return channel === "linkedin" ? li : channel === "x" ? x : null;
}

export function PostEditor({ row, channel, value, onChange, disabled, typedOnly }: EditorProps<PickedValue> & { typedOnly?: boolean }) {
  const posts = usePosts(channel, typedOnly);
  const [id, setId] = React.useState("");
  if (channel === "meta" && !typedOnly) return <MetaPostEditor value={value} onChange={onChange} disabled={disabled} />;
  const options = posts?.data ?? [];
  if (posts && options.length > 0) {
    return (
      <ChoiceSelect label={controlName(channel, row)} items={options} value={value?.id ?? null} placeholder="Choose a post" disabled={disabled}
        onChange={(v) => onChange({ id: v, label: options.find((o) => o.value === v)?.label.slice(0, 200) })} />
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <EditorField label={controlName(channel, row)}>
          <Input value={id} placeholder={value ? (value.label ?? value.id) : typedOnly ? "The form's id" : "The post's id"} disabled={disabled} className={INPUT_CLS} onValueChange={(v) => setId(v)} />
        </EditorField>
        <Button aria-label={controlName(channel, row, "use")} className={SMALL_BTN_CLS} disabled={disabled || !id.trim()} onClick={() => { onChange({ id: id.trim() }); setId(""); }}>{typedOnly ? "Use this form" : "Use this post"}</Button>
      </div>
      {posts?.isError && <span className="block text-micro text-muted-foreground">The channel&rsquo;s posts could not be read just now, so type the post&rsquo;s id.</span>}
    </div>
  );
}

/** Instagram and Facebook: the posts of the Page and Instagram account saved for this business, the same list the plan's own row shows. */
function MetaPostEditor({ value, onChange, disabled }: Pick<EditorProps<PickedValue>, "value" | "onChange" | "disabled">) {
  return <MetaPostSelect value={value} onChange={onChange} facebook instagram disabled={disabled} />;
}

/** A lead form, picked the same way: typed id (no reader lists a channel's lead forms yet). */
export function FormEditor(p: EditorProps<PickedValue>) {
  return <PostEditor {...p} typedOnly />;
}
