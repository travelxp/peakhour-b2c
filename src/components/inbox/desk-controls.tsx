"use client";

import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Check, Flag, Tag, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AssigneeBadge, PriorityBadge, TagChips, ViewersText } from "@/components/inbox/desk-badges";
import { useAuth } from "@/providers/auth-provider";
import { useAssignThread, useDeskTags, useDeskTeam, useSetPriority, useSetThreadTags, useTagAdmin } from "@/hooks/use-inbox-desk";
import { actionError } from "@/lib/inbox-customer";
import {
  TAGS_PER_THREAD_MAX,
  TAG_LIMIT,
  assigneeFor,
  canManageDesk,
  canWorkConversation,
  createFlightGuard,
  tagNameError,
  toggleTag,
  viewersLine,
  type DeskTag,
  type Priority,
  type TeamMemberRef,
  type ThreadAssignee,
  type Viewer,
} from "@/lib/inbox-desk";

// ★LOADED ON DEMAND (bundle budget): ui-sdk's Menu. Until it arrives, the trigger shows as a disabled button of the same look and words.
const LazyAssignMenu = lazy(() => import("@/components/inbox/assign-menu").then((m) => ({ default: m.AssignMenu })));
function AssignMenu(props: React.ComponentProps<typeof LazyAssignMenu>) {
  // ★A PRESS BEFORE THE MENU LOADS (a click, or the A shortcut, which clicks) is kept: the real menu opens as it arrives. It only opens:
  //  assigning still goes through the real items and their confirm.
  const [pressed, setPressed] = useState(false);
  return (
    <Suspense
      fallback={
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded="false"
          aria-busy={pressed || undefined}
          data-loading="true"
          disabled={props.busy}
          aria-label="Assign this conversation"
          className={buttonVariants({ variant: "outline", size: "xs" })}
          onClick={() => setPressed(true)}
        >
          <UserRound aria-hidden="true" />
          {props.assignee ? <span className="max-w-28 truncate max-sm:hidden">{props.assignee.name}</span> : "Assign"}
        </button>
      }
    >
      <LazyAssignMenu {...props} defaultOpen={pressed} />
    </Suspense>
  );
}

/** The tag list and the "new tag" row: the popover's content, and the dialog's (a conversation's ⋯ menu opens it). */
export function TagPickerBody({
  canCreateTag,
  tags,
  tagIds,
  busy,
  onToggleTag,
  onCreate,
  newTag,
  setNewTag,
  tagError,
}: {
  canCreateTag: boolean;
  tags: readonly DeskTag[];
  tagIds: readonly string[];
  busy: boolean;
  onToggleTag: (tagId: string) => void;
  onCreate: () => void;
  newTag: string;
  setNewTag: (v: string) => void;
  tagError: string | null;
}) {
  return (
    <>
          {tags.length === 0 && <p className="text-xs text-muted-foreground">{canCreateTag ? "No tags yet. Create the first one below." : "No tags yet. An owner or admin can create them."}</p>}
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {tags.map((t) => {
              const on = tagIds.includes(t.id);
              const atLimit = !on && tagIds.length >= TAGS_PER_THREAD_MAX;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  disabled={busy || atLimit}
                  onClick={() => onToggleTag(t.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted disabled:opacity-50"
                >
                  <span className="truncate">{t.name}</span>
                  {on && <Check className="size-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
          {tagIds.length >= TAGS_PER_THREAD_MAX && <p className="text-xs text-muted-foreground">A conversation can carry up to {TAGS_PER_THREAD_MAX} tags.</p>}
          {canCreateTag && (
            <div className="space-y-1 border-t pt-2">
              <div className="flex gap-1.5">
                <Input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="New tag" aria-label="New tag name" className="h-8 text-xs" maxLength={30} />
                <Button size="sm" variant="outline" disabled={!newTag.trim() || tags.length >= TAG_LIMIT} onClick={() => onCreate()}>
                  Add
                </Button>
              </div>
              {tags.length >= TAG_LIMIT && <p className="text-xs text-muted-foreground">You have {TAG_LIMIT} tags, the most a business can have. Delete one in Team desk settings to add another.</p>}
              {tagError && (
                <p role="alert" className="text-xs text-destructive">
                  {tagError}
                </p>
              )}
            </div>
          )}
    </>
  );
}

/**
 * The open conversation's assign control and tag editor (I3a), under the title in the thread header.
 *
 * ★A VIEWER SEES WHO HAS IT AND WHICH TAGS IT CARRIES, AND NO CONTROL. The api refuses a viewer's write; this does not offer one.
 * The pure view is below the hook-using container so the gate can be tested as markup.
 */
export function DeskControlsView({
  canWork,
  canCreateTag,
  assignee,
  me,
  team,
  tags,
  tagIds,
  busy,
  onAssign,
  onToggleTag,
  onCreateTag,
  priority = "normal",
  onPriority,
  viewers,
  compact = false,
}: {
  /** Console redesign: only the assign control (flag, tags and who else is here moved into the conversation's ⋯ menu and the header's line). */
  compact?: boolean;
  /** SA-10: flagged by a person, the control that flips it, and who else has the conversation open. All optional so an older caller still renders. */
  priority?: Priority;
  onPriority?: (next: Priority) => void;
  viewers?: readonly Viewer[];
  canWork: boolean;
  canCreateTag: boolean;
  assignee: ThreadAssignee | null;
  me: string | null;
  team: readonly TeamMemberRef[];
  tags: readonly DeskTag[];
  tagIds: readonly string[];
  busy: boolean;
  /** A teammate's id, "me" or null (unassign). */
  onAssign: (pick: string | null) => void;
  onToggleTag: (tagId: string) => void;
  /** Resolves to a plain error to show, or null when the tag was created. */
  onCreateTag: (name: string) => Promise<string | null>;
}) {
  const [newTag, setNewTag] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const creating = useRef(false);
  const viewing = viewersLine(viewers, me);

  if (!canWork) {
    return compact ? (
      <span className="text-xs text-muted-foreground" data-testid="desk-readonly">
        {assignee ? `Assigned to ${assignee.name}` : "Not assigned"}
      </span>
    ) : (
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" data-testid="desk-readonly">
        <AssigneeBadge assignee={assignee} />
        <span>{assignee ? `Assigned to ${assignee.name}` : "Not assigned"}</span>
        <PriorityBadge priority={priority} />
        <TagChips tagIds={tagIds} tags={tags} />
        <ViewersText line={viewing} />
      </div>
    );
  }

  const others = team.filter((t) => t.userId !== me);
  async function create() {
    if (creating.current) return;
    const err = tagNameError(newTag, tags);
    if (err) return void setTagError(err);
    creating.current = true;
    try {
      const failed = await onCreateTag(newTag);
      setTagError(failed);
      if (!failed) setNewTag("");
    } finally {
      creating.current = false;
    }
  }

  if (compact) return <AssignMenu assignee={assignee} me={me} others={others} busy={busy} onAssign={onAssign} />;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5" data-testid="desk-controls">
      <AssignMenu assignee={assignee} me={me} others={others} busy={busy} onAssign={onAssign} />

      {onPriority && (
        <Button
          size="xs"
          variant={priority === "high" ? "secondary" : "outline"}
          aria-pressed={priority === "high"}
          disabled={busy}
          aria-label={priority === "high" ? "Remove high priority" : "Flag as high priority"}
          onClick={() => onPriority(priority === "high" ? "normal" : "high")}
        >
          <Flag />
          {priority === "high" ? "High priority" : "Flag"}
        </Button>
      )}
      <TagChips tagIds={tagIds} tags={tags} />
      <Popover>
        <PopoverTrigger asChild>
          <Button size="xs" variant="ghost" aria-label="Edit tags">
            <Tag />
            Tags
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 space-y-2 p-3">
          <TagPickerBody canCreateTag={canCreateTag} tags={tags} tagIds={tagIds} busy={busy} onToggleTag={onToggleTag} onCreate={() => void create()} newTag={newTag} setNewTag={setNewTag} tagError={tagError} />
        </PopoverContent>
      </Popover>
      <ViewersText line={viewing} />
    </div>
  );
}

/** The wired control: the teammates, the tags, and the two writes (optimistic, put back with a plain message on a failure). */
export function ThreadDeskControls({
  threadId,
  role,
  assignee,
  tagIds,
  priority,
  viewers,
  compact,
}: {
  threadId: string;
  role: string | null;
  assignee: ThreadAssignee | null;
  tagIds: string[];
  priority?: Priority;
  viewers?: readonly Viewer[];
  compact?: boolean;
}) {
  const canWork = canWorkConversation(role);
  const team = useDeskTeam(canWork);
  const tags = useDeskTags();
  const assign = useAssignThread(threadId);
  const setTags = useSetThreadTags(threadId);
  const setPriority = useSetPriority(threadId);
  const priorityGuard = useState(createFlightGuard)[0];
  const admin = useTagAdmin();
  // one guard per control, and per thread: held in a ref so two clicks in one tick are one request
  const assignGuard = useState(createFlightGuard)[0];
  const tagGuard = useState(createFlightGuard)[0];

  const { user } = useAuth();
  const list = team.data?.team ?? [];
  // the team answer, else the signed-in person: "Assign to me" must not read as "Unassigned" while the team is still loading
  const me = team.data?.me ?? user?._id ?? null;
  // the tags as of NOW, for a write that starts after an await (a tag ticked while a new one was being created is not undone)
  const latestTags = useRef(tagIds);
  useEffect(() => {
    latestTags.current = tagIds;
  });

  return (
    <DeskControlsView
      canWork={canWork}
      canCreateTag={canManageDesk(role)}
      assignee={assignee}
      me={me}
      team={list}
      tags={tags.data?.tags ?? []}
      tagIds={tagIds}
      busy={assign.isPending || setTags.isPending}
      priority={priority ?? "normal"}
      viewers={viewers}
      {...(compact ? { compact: true } : {})}
      onPriority={(next) =>
        void priorityGuard.run(() =>
          setPriority.mutateAsync(next).catch((e: unknown) => {
            toast.error(actionError(e, "Changing the priority"));
          }),
        )
      }
      onAssign={(pick) =>
        void assignGuard.run(() =>
          assign.mutateAsync({ pick, optimistic: assigneeFor(pick, me, list) }).catch((e: unknown) => {
            toast.error(actionError(e, "Assigning this conversation"));
          }),
        )
      }
      onToggleTag={(tagId) =>
        void tagGuard.run(() =>
          setTags.mutateAsync(toggleTag(tagIds, tagId)).catch((e: unknown) => {
            toast.error(actionError(e, "Changing the tags"));
          }),
        )
      }
      onCreateTag={async (name) => {
        let created: DeskTag;
        try {
          created = await admin.create.mutateAsync(name);
        } catch (e) {
          return actionError(e, "Creating the tag");
        }
        // a tag made from a conversation goes onto it: that is why the person made it. ★SAYS SO WHEN IT DID NOT: the tag exists now,
        //  and "created" must not read as "applied".
        const current = latestTags.current;
        if (current.length >= TAGS_PER_THREAD_MAX) return `Tag created, but this conversation already has ${TAGS_PER_THREAD_MAX} tags. Remove one, then tick the new tag.`;
        // ★A TICK STILL IN FLIGHT: running now would be skipped by the guard and read as applied. Say so instead.
        if (tagGuard.busy) return "Tag created. Another tag change is still saving, so tick the new tag in a moment.";
        let failed: string | null = null;
        await tagGuard.run(async () => {
          try {
            await setTags.mutateAsync([...latestTags.current, created.id]);
          } catch (e) {
            failed = `Tag created, but it was not added to this conversation. ${actionError(e, "Adding the tag")}`;
          }
        });
        return failed;
      }}
    />
  );
}

/**
 * "Tags…" from a conversation's ⋯ menu: the same tag list and "new tag" row as the old popover, in a dialog, written through the same hooks.
 * ★MOUNTED ONLY WHILE OPEN (the caller renders it when asked), so a closed dialog costs no request.
 */
export function TagsDialog({ threadId, role, tagIds, onClose }: { threadId: string; role: string | null; tagIds: string[]; onClose: () => void }) {
  const tags = useDeskTags();
  const setTags = useSetThreadTags(threadId);
  const admin = useTagAdmin();
  const guard = useState(createFlightGuard)[0];
  const [newTag, setNewTag] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const list = tags.data?.tags ?? [];
  const latest = useRef(tagIds);
  useEffect(() => {
    latest.current = tagIds;
  });
  async function create() {
    const err = tagNameError(newTag, list);
    if (err) return void setTagError(err);
    try {
      const created = await admin.create.mutateAsync(newTag);
      setNewTag("");
      setTagError(null);
      if (latest.current.length >= TAGS_PER_THREAD_MAX) return void setTagError(`Tag created, but this conversation already has ${TAGS_PER_THREAD_MAX} tags. Remove one, then tick the new tag.`);
      await setTags.mutateAsync([...latest.current, created.id]);
    } catch (e) {
      setTagError(actionError(e, "Creating the tag"));
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>Tags help you find this conversation later.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <TagPickerBody
            canCreateTag={canManageDesk(role)}
            tags={list}
            tagIds={tagIds}
            busy={setTags.isPending}
            onToggleTag={(id) =>
              void guard.run(() =>
                setTags.mutateAsync(toggleTag(tagIds, id)).catch((e: unknown) => {
                  toast.error(actionError(e, "Changing the tags"));
                }),
              )
            }
            onCreate={() => void create()}
            newTag={newTag}
            setNewTag={setNewTag}
            tagError={tagError}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
