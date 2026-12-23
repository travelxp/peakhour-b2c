"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { DrivePicker } from "@/components/drive/drive-picker";
import { ApiError } from "@/lib/api";
import { presenceSetupApi, type DraftEdit } from "@/lib/api/presence-setup";
import { addressOf, checkBlock, methodWords, reminderNote, setupPhase, WEB_PAGES_HREF, type CreateAnswer, type SetupDraftView, type SetupView, type VerificationRead } from "@/lib/presence-setup";
import { useBusinessZone } from "@/hooks/use-business-zone";
import { useRefreshSetup, useSetupVerification, useSetupView } from "@/hooks/use-presence-setup";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { presenceConnectionWords } from "@/lib/presence-panels";

/**
 * The not-on-the-network-yet screens (prototype situations "No profile yet" and "Verifying"). NO NETWORK IS NAMED: its words come from `view.label`, a step it
 * does not offer is not drawn, and a press that needs an admin says so when the api answers 403.
 */

const errText = (e: unknown): string => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong. Try again.");

function Card({ title, step, done, children, id }: { title: string; step?: number; done?: boolean; children: ReactNode; id?: string }) {
  return (
    <section id={id} aria-label={title} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        {step ? (
          <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
            {done ? <Check className="size-3.5" /> : step}
          </span>
        ) : null}
        <span>{title}</span>
        {done ? <span className="sr-only">(done)</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
      {text}
    </p>
  ) : null;
}

/** One async press: the busy flag and the error, shown where it was pressed. */
function usePress(after: () => Promise<unknown> | void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await fn();
      await after();
      return r;
    } catch (e) {
      setProblem(errText(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run };
}

// Step 1

function FindCard({ view, network, refresh }: { view: SetupView; network: string | undefined; refresh: () => Promise<unknown> }) {
  const [name, setName] = useState(view.find?.query.name ?? "");
  const [address, setAddress] = useState(view.find?.query.address ?? "");
  const press = usePress(refresh);
  const f = view.find;
  const decided = f?.decision;
  return (
    <Card step={1} title={`Is ${view.label} already showing you?`} done={!!decided}>
      <p className="text-sm text-muted-foreground">Check before you make a second listing. This check is free.</p>
      {view.canEdit ? (
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void press.run(() => presenceSetupApi.find(network, { name: name.trim(), ...(address.trim() ? { address: address.trim() } : {}) }));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="setup-find-name">Business name</Label>
            <Input id="setup-find-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="setup-find-address">Town or address</Label>
            <Input id="setup-find-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={512} />
          </div>
          <Button type="submit" disabled={press.busy || !name.trim()}>
            {press.busy ? "Checking..." : f ? "Check again" : "Check"}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">An editor, admin or owner can run this check.</p>
      )}
      <Problem text={press.problem} />
      {f ? (
        f.hits.length ? (
          <ul className="flex flex-col gap-2" aria-label="Places found">
            {f.hits.map((h) => (
              <li key={h.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <span className="min-w-0">
                  <b className="block font-medium">{h.name}</b>
                  <span className="block text-muted-foreground">
                    {h.address}
                    {h.category ? ` · ${h.category}` : ""}
                  </span>
                </span>
                {view.canEdit ? (
                  <Button size="sm" variant={f.chosenRef === h.ref ? "default" : "outline"} disabled={press.busy} aria-label={`This is mine: ${h.name}`} onClick={() => void press.run(() => presenceSetupApi.answer(network, { decision: "mine", ref: h.ref }))}>
                    {f.chosenRef === h.ref ? "Marked as yours" : "This is mine"}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm" role="status">
            Nothing matching was found on {view.label}.
          </p>
        )
      ) : null}
      {f && view.canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={decided === "none" ? "default" : "outline"} disabled={press.busy} onClick={() => void press.run(() => presenceSetupApi.answer(network, { decision: "none" }))}>
            None of these
          </Button>
        </div>
      ) : null}
      {f && view.canEdit && decided === "mine" && view.connection.state !== "connected" ? (
        <p className="text-sm text-muted-foreground" role="status">
          Connect your account below first. We will then check that it manages that place; if it does not, we will show you where to claim it.
        </p>
      ) : null}
      {f && view.canEdit && decided === "mine" && view.connection.state === "connected" ? (
        view.connection.managesChosen ? (
          <p className="text-sm text-muted-foreground" role="status">
            Your account manages that place, so we will use it instead of making a new one.
          </p>
        ) : (
          <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3 text-sm" role="status">
            <p>
              Your connected account does not manage that place yet, so it cannot be used here until it does. Claim it on {view.label}, then come back and connect again.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {view.connection.manageUrl ? (
                <Button size="sm" variant="outline" asChild>
                  <a href={view.connection.manageUrl} target="_blank" rel="noreferrer">
                    Claim it on {view.label}
                  </a>
                </Button>
              ) : null}
              {view.connection.connectHref ? (
                <Button size="sm" asChild>
                  <Link href={view.connection.connectHref}>I have claimed it, connect again</Link>
                </Button>
              ) : null}
            </div>
          </div>
        )
      ) : null}
    </Card>
  );
}

// Step 2

const linesOf = (s: string) =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);

function DraftCard({ view, network, refresh }: { view: SetupView; network: string | undefined; refresh: () => Promise<unknown> }) {
  const press = usePress(refresh);
  const d = view.draft;
  if (!d) {
    return (
      <Card step={2} title="We prepare your listing">
        <p className="text-sm text-muted-foreground">We fill it from what Peakhour already holds: your profile, your store and your website. Nothing is charged. You read it once and correct what is wrong.</p>
        {view.canEdit ? (
          <div>
            <Button disabled={press.busy} onClick={() => void press.run(() => presenceSetupApi.seed(network))}>
              {press.busy ? "Preparing..." : "Prepare my listing"}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">An editor, admin or owner can prepare it.</p>
        )}
        <Problem text={press.problem} />
      </Card>
    );
  }
  return <DraftForm key={d.confirmedAt ?? "unconfirmed"} view={view} d={d} network={network} refresh={refresh} />;
}

function DraftForm({ view, d, network, refresh }: { view: SetupView; d: SetupDraftView; network: string | undefined; refresh: () => Promise<unknown> }) {
  const press = usePress(refresh);
  const [f, setF] = useState(() => ({
    name: d.name,
    delivery: d.serviceAreaOnly,
    areas: d.serviceAreas.join("\n"),
    line1: d.address?.line1 ?? "",
    line2: d.address?.line2 ?? "",
    city: d.address?.city ?? "",
    region: d.address?.region ?? "",
    postalCode: d.address?.postalCode ?? "",
    country: d.address?.country ?? "",
    phone: d.phone ?? "",
    website: d.website ?? "",
    description: d.description ?? "",
  }));
  const [media, setMedia] = useState<string[]>(d.mediaIds);
  const [catQuery, setCatQuery] = useState("");
  const [cats, setCats] = useState<Array<{ id: string; label: string }> | null>(null);
  const [catProblem, setCatProblem] = useState<string | null>(null);
  const edit = view.canEdit && !view.place;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const patch = (): DraftEdit => ({
    name: f.name,
    serviceAreaOnly: f.delivery,
    serviceAreas: f.delivery ? linesOf(f.areas) : [],
    // ★NEVER AN EMPTY COUNTRY (it would erase the one held). A delivery-only business's address is kept private and only what was typed is sent: the api merges it
    // into what it holds, so a street typed earlier is not wiped by a blank box.
    address: addressOf(f),
    phone: f.phone,
    website: f.website,
    description: f.description,
    mediaIds: media,
  });
  const connected = view.connection.state === "connected";
  const searchCats = async () => {
    setCatProblem(null);
    try {
      const country = (f.country || "").trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(country)) throw new Error("Enter the two-letter country code (for example IN) to search categories.");
      setCats((await presenceSetupApi.categories(network, country, catQuery)).items);
    } catch (e) {
      setCats(null);
      setCatProblem(errText(e));
    }
  };
  const from = d.seededFrom.map((s) => (s === "profile" ? "profile" : s === "store" ? "store" : "website"));
  return (
    <Card step={2} title="We prepared your listing" done={!!d.confirmedAt}>
      <p className="text-sm text-muted-foreground">
        Filled from your {from.length ? from.join(", ") : "records"}. Read it once and correct what is wrong. {d.confirmedAt ? "You have confirmed it." : ""}
      </p>
      <form className="grid gap-3" onSubmit={(e) => e.preventDefault()}>
        <div className="grid gap-1.5">
          <Label htmlFor="setup-name">Name</Label>
          <Input id="setup-name" value={f.name} onChange={set("name")} disabled={!edit} maxLength={256} />
        </div>
        <fieldset className="grid gap-1.5" disabled={!edit}>
          <legend className="text-sm font-medium">Category</legend>
          <p className="text-sm">
            {d.category ? (
              <b className="font-medium">{d.category.label}</b>
            ) : d.categoryHint ? (
              <>You described the business as &ldquo;{d.categoryHint}&rdquo;. Choose the closest category from the list.</>
            ) : (
              "Choose a category from the list."
            )}
          </p>
          {connected ? (
            <>
              <div className="flex gap-2">
                <Input aria-label="Search categories" value={catQuery} onChange={(e) => setCatQuery(e.target.value)} placeholder="Bakery, plumber, salon" />
                <Button type="button" variant="outline" onClick={() => void searchCats()}>
                  Search
                </Button>
              </div>
              <Problem text={catProblem} />
              {cats ? (
                cats.length ? (
                  <ul className="flex flex-wrap gap-2" aria-label="Categories found">
                    {cats.map((c) => (
                      <li key={c.id}>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={press.busy}
                          onClick={() =>
                            void press.run(async () => {
                              await presenceSetupApi.edit(network, { category: { id: c.id, label: c.label } });
                              setCats(null);
                            })
                          }
                        >
                          {c.label}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground" role="status">
                    No category matches that. Try another word.
                  </p>
                )
              ) : null}
            </>
          ) : (
            <p className="text-micro text-muted-foreground">You can pick the category once your account is connected, in the next step.</p>
          )}
        </fieldset>
        <div className="flex items-start gap-2">
          <input id="setup-delivery" type="checkbox" className="mt-1 size-4" checked={f.delivery} disabled={!edit} onChange={(e) => setF((p) => ({ ...p, delivery: e.target.checked }))} />
          <Label htmlFor="setup-delivery" className="font-normal">
            Customers do not visit me. I deliver or travel to them, so my address stays hidden.
          </Label>
        </div>
        {f.delivery ? (
          <>
          <div className="grid gap-1.5">
            <Label htmlFor="setup-areas">Areas you serve</Label>
            <Textarea id="setup-areas" rows={3} value={f.areas} onChange={set("areas")} disabled={!edit} placeholder="One area a line, up to 20" />
          </div>
          <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" disabled={!edit}>
            <legend className="px-1 text-sm font-medium">Where we can send the code (private)</legend>
            <p className="text-micro text-muted-foreground sm:col-span-2">Your address is never shown to customers. It is only used to check the listing is yours. Anything you entered before is already saved; type here only to change it.</p>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="setup-pline1">Street address</Label>
              <Input id="setup-pline1" value={f.line1} onChange={set("line1")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-pcity">Town or city</Label>
              <Input id="setup-pcity" value={f.city} onChange={set("city")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-ppostal">Postal code</Label>
              <Input id="setup-ppostal" value={f.postalCode} onChange={set("postalCode")} />
            </div>
          </fieldset>
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="setup-line1">Street address</Label>
              <Input id="setup-line1" value={f.line1} onChange={set("line1")} disabled={!edit} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-line2">Building or area</Label>
              <Input id="setup-line2" value={f.line2} onChange={set("line2")} disabled={!edit} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-city">Town or city</Label>
              <Input id="setup-city" value={f.city} onChange={set("city")} disabled={!edit} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-region">State or region</Label>
              <Input id="setup-region" value={f.region} onChange={set("region")} disabled={!edit} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="setup-postal">Postal code</Label>
              <Input id="setup-postal" value={f.postalCode} onChange={set("postalCode")} disabled={!edit} />
            </div>
          </div>
        )}
        <div className="grid gap-1.5 sm:max-w-40">
          <Label htmlFor="setup-country">Country code</Label>
          <Input id="setup-country" value={f.country} onChange={set("country")} disabled={!edit} maxLength={2} placeholder="IN" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="setup-phone">Phone</Label>
            <Input id="setup-phone" type="tel" value={f.phone} onChange={set("phone")} disabled={!edit} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="setup-website">Website</Label>
            <Input id="setup-website" type="url" value={f.website} onChange={set("website")} disabled={!edit} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="setup-desc">Description</Label>
          <Textarea id="setup-desc" rows={4} maxLength={750} value={f.description} onChange={set("description")} disabled={!edit} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">{media.length ? `${media.length} ${media.length === 1 ? "photo" : "photos"} chosen` : "No photos chosen"}</span>
          {edit ? (
            <>
              <DrivePicker
                destination={{ kind: "presence", channel: view.network }}
                attached={media.length}
                tabs={["drive", "upload"]}
                requirePublicUrl={false}
                needUrl={false}
                uploadAs="private"
                addLabel="Use these photos"
                trigger={
                  <Button type="button" size="sm" variant="outline">
                    Choose from Drive
                  </Button>
                }
                onSelect={(assets) => setMedia((m) => [...new Set([...m, ...assets.map((a) => a.id)])].slice(0, 10))}
              />
              {media.length ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => setMedia([])}>
                  Clear photos
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
        <p className="text-micro text-muted-foreground">Photos are added after the listing exists, from the Listing page.</p>
      </form>
      {d.issues.length ? (
        <ul className="list-disc pl-5 text-sm text-muted-foreground" aria-label="Still needed">
          {d.issues.map((i) => (
            <li key={i.field}>{i.message}</li>
          ))}
        </ul>
      ) : null}
      <Problem text={press.problem} />
      {edit ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={press.busy} onClick={() => void press.run(() => presenceSetupApi.edit(network, patch()))}>
            Save changes
          </Button>
          <Button
            disabled={press.busy || d.issues.length > 0}
            onClick={() =>
              void press.run(async () => {
                await presenceSetupApi.edit(network, patch());
                await presenceSetupApi.confirm(network);
              })
            }
          >
            {press.busy ? "Saving..." : d.confirmedAt ? "Confirm again" : "I have read it and it is right"}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

// Step 3: connect, then create or link

function CreateCard({ view, network, refresh }: { view: SetupView; network: string | undefined; refresh: () => Promise<unknown> }) {
  const press = usePress(refresh);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [matches, setMatches] = useState<Extract<CreateAnswer, { outcome: "exists" }>["matches"] | null>(null);
  const c = view.connection;
  const ready = !!view.draft?.confirmedAt;
  const done = !!view.place;
  const create = () =>
    void press.run(async () => {
      const r = await presenceSetupApi.create(network);
      if (r.outcome === "exists") setMatches(r.matches);
      setConfirmOpen(false);
    });
  return (
    <Card step={3} title={done ? `Your listing is on ${view.label}` : `Connect, then create it on ${view.label}`} done={done}>
      {done ? (
        <>
          <p className="text-sm">{view.place!.via === "linked" ? "You are using the place your account already had." : "Your listing was created from the draft."}</p>
          {!c.managesPlace ? (
            <>
              <p className="text-sm text-muted-foreground">Add this place to your connection so Peakhour can read and manage it, then press the button.</p>
              <div className="flex flex-wrap gap-2">
                {c.connectHref ? (
                  <Button asChild variant="outline">
                    <Link href={c.connectHref}>Choose places</Link>
                  </Button>
                ) : null}
                {view.canCreate && !view.place!.linked ? (
                  <Button disabled={press.busy} onClick={() => void press.run(() => presenceSetupApi.linked(network))}>
                    I have saved it
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </>
      ) : c.state !== "connected" ? (
        <>
          <p className="text-sm text-muted-foreground">
            {c.state === "needs_reconnect"
              ? `${view.label}: ${presenceConnectionWords("needs_reconnect")}. Reconnect it to go on.`
              : `Connect your ${view.label} account. If it already manages a place that matches, we use that instead of making a second one.`}
          </p>
          {c.connectHref ? (
            <div>
              <Button asChild>
                <Link href={c.connectHref}>
                  {c.state === "needs_reconnect" ? "Reconnect" : "Connect"} {view.label}
                </Link>
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {!view.writes.released ? (
            <p role="status" className="rounded-md border border-dashed p-3 text-sm">
              {view.writes.reason ?? "Peakhour is still setting this up."} Your draft is saved. Creating the listing starts when this is switched on.
            </p>
          ) : null}
          {!ready ? <p className="text-sm text-muted-foreground">Read and confirm your listing above first.</p> : null}
          {matches ? (
            <div className="flex flex-col gap-2" role="status">
              <p className="text-sm">Your account already manages a matching place. Use it instead of making a new one.</p>
              <ul className="flex flex-col gap-2">
                {matches.map((m) => (
                  <li key={m.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                    <span>
                      <b className="block font-medium">{m.name}</b>
                      <span className="text-muted-foreground">{m.address}</span>
                    </span>
                    {view.canCreate ? (
                      <Button
                        size="sm"
                        disabled={press.busy}
                        onClick={() =>
                          void press.run(async () => {
                            await presenceSetupApi.link(network, m.ref);
                            setMatches(null);
                          })
                        }
                      >
                        Use this place
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {view.canCreate ? (
            <div className="flex flex-col gap-2">
              <div>
                <Button disabled={press.busy || !ready || !view.writes.released} onClick={() => setConfirmOpen(true)}>
                  {press.busy ? "Creating..." : `Create my listing on ${view.label}`}
                </Button>
              </div>
              <ConfirmAction
                inline
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                title={`Create this listing on ${view.label}?`}
                what={`Your prepared listing is sent to ${view.label} as a new place under your account.`}
                where={view.label}
                stops="It stays until you remove it on the network."
                confirmLabel="Yes, create it"
                pending={press.busy}
                onConfirm={create}
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">An admin or owner creates the listing.</p>
          )}
        </>
      )}
      <Problem text={press.problem} />
    </Card>
  );
}

// Step 4: the check

function VerifyCard({ view, network, read, refresh }: { view: SetupView; network: string | undefined; read: VerificationRead | null; refresh: () => Promise<unknown> }) {
  const press = usePress(refresh);
  const [method, setMethod] = useState<string>("");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const zone = useBusinessZone();
  if (!read) return null;
  const verified = read.state === "verified";
  const chosen = read.options.find((o) => o.method === method);
  // the drawn block: sent day, where it went, when it usually arrives, how long the code is good. Only what is known (see checkBlock).
  const block = read.requestedAt ? checkBlock({ ...read, method: read.method ?? view.verification?.method }, zone ?? undefined) : null;
  const note = reminderNote(read);
  return (
    <Card step={4} title={verified ? "Verified" : `${view.label} is checking it is yours`} done={verified}>
      {verified ? (
        <p className="text-sm">{view.label} confirmed this listing is yours.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{view.label} checks a new listing is really yours before it shows to customers. Peakhour cannot do this step for you.</p>
          {block ? (
            <div className="grid gap-1 rounded-md border bg-muted/30 p-3 text-sm" role="status" data-testid="check-block">
              <p className="font-medium">{block.sent}</p>
              {block.to ? <p>{block.to}</p> : null}
              {block.arrives || block.valid ? <p className="text-muted-foreground">{[block.arrives, block.valid].filter(Boolean).join(" ")}</p> : null}
              {view.canCreate && read.complete ? (
                <a className="w-fit text-primary underline-offset-2 hover:underline" href="#setup-code">Enter the code</a>
              ) : read.manageUrl ? (
                <a className="w-fit text-primary underline-offset-2 hover:underline" href={read.manageUrl} target="_blank" rel="noopener noreferrer">Enter the code</a>
              ) : null}
            </div>
          ) : null}
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
          {read.start && view.canCreate ? (
            <fieldset className="grid gap-2" disabled={press.busy}>
              <legend className="text-sm font-medium">{read.requestedAt ? "Ask for a new code" : "How should we check?"}</legend>
              {read.options.length ? (
                read.options.map((o) => (
                  <label key={o.method} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="setup-method" className="size-4" value={o.method} checked={method === o.method} onChange={() => setMethod(o.method)} />
                    <span>
                      {methodWords(o.method)}
                      {o.to ? ` to ${o.to}` : ""}
                      {o.expectedDays ? ` (about ${o.expectedDays} days)` : ""}
                    </span>
                  </label>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{view.label} offers no way to check this listing yet.</p>
              )}
              {chosen?.needs ? (
                <div className="grid gap-1.5 sm:max-w-xs">
                  <Label htmlFor="setup-contact">{chosen.needs === "email" ? "Email address for the code" : "Phone number for the code"}</Label>
                  <Input id="setup-contact" value={contact} onChange={(e) => setContact(e.target.value)} type={chosen.needs === "email" ? "email" : "tel"} />
                </div>
              ) : null}
              <div>
                <Button
                  disabled={!method || press.busy || (!!chosen?.needs && !contact.trim())}
                  onClick={() => void press.run(() => presenceSetupApi.start(network, { method, ...(chosen?.needs === "email" ? { email: contact.trim() } : chosen?.needs === "phone" ? { phone: contact.trim() } : {}) }))}
                >
                  {press.busy ? "Asking..." : "Send the code"}
                </Button>
              </div>
            </fieldset>
          ) : view.canCreate ? (
            <>
              <p className="text-sm">Ask for the code on {view.label}&rsquo;s own page, then tell us when you did so we can remind you.</p>
              <div className="flex flex-wrap gap-2">
                {read.manageUrl ? (
                  <Button asChild variant="outline">
                    <a href={read.manageUrl} target="_blank" rel="noopener noreferrer">
                      Open {view.label}
                    </a>
                  </Button>
                ) : null}
                {!read.requestedAt ? (
                  <Button variant="outline" disabled={press.busy} onClick={() => void press.run(() => presenceSetupApi.record(network, { method: "postcard" }))}>
                    I asked for a postcard today
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">An admin or owner asks for the code.</p>
          )}
          {view.canCreate ? (
            read.complete ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.trim())
                    void press.run(async () => {
                      const r = await presenceSetupApi.complete(network, code.trim());
                      setWrong(!r.verified);
                      if (r.verified) setCode("");
                    });
                }}
              >
                <div className="grid gap-1.5">
                  <Label htmlFor="setup-code">Code you received</Label>
                  <Input
                    id="setup-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setWrong(false);
                    }}
                    maxLength={16}
                    className="w-40"
                  />
                </div>
                <Button type="submit" disabled={press.busy || !code.trim()}>
                  Check the code
                </Button>
              </form>
            ) : read.manageUrl ? (
              <p className="text-sm text-muted-foreground">
                Enter the code on{" "}
                <a className="underline" href={read.manageUrl} target="_blank" rel="noopener noreferrer">
                  {view.label}&rsquo;s own page
                </a>
                .
              </p>
            ) : null
          ) : null}
          {wrong ? (
            <p role="alert" className="text-sm text-destructive-on-tint">
              {view.label} did not accept that code. Check it and try again.
            </p>
          ) : null}
        </>
      )}
      <Problem text={press.problem} />
    </Card>
  );
}

// The whole path

function WaitCard({ view, verified }: { view: SetupView; verified: boolean }) {
  if (verified || !(view.draft?.confirmedAt || view.place)) return null;
  return (
    <Card title="Ready while you wait">
      <ul className="flex flex-col gap-1.5 text-sm">
        <li className="flex items-center gap-2">
          <Check aria-hidden className="size-4 text-success" />
          Your listing is prepared and saved.
        </li>
        <li>
          Make sure the name, address and phone on your website match.{" "}
          <Link className="underline" href={WEB_PAGES_HREF}>
            Open Web pages
          </Link>
          .
        </li>
        <li className="text-muted-foreground">Your review link and replies to reviews start after {view.label} has verified the listing.</li>
      </ul>
    </Card>
  );
}

export function PresenceSetup({ network, view }: { network: string | undefined; view: SetupView }) {
  const refresh = useRefreshSetup(network);
  // a place already stored as verified is not read again
  const wantsCheck = view.steps.verification && !!view.place && !view.verified;
  const vQ = useSetupVerification(network, wantsCheck);
  const read = vQ.data?.verification ?? null;
  const verified = view.verified ? true : wantsCheck ? (vQ.isSuccess ? read?.state === "verified" : null) : null;
  const phase = setupPhase(view, verified);
  const heading = { find: "Check first", prepare: "Prepare your listing", connect: "Connect your account", create: "Create your listing", verify: `${view.label} is checking it is yours`, done: "All set" }[phase];
  return (
    <div className="flex flex-col gap-3.5">
      <div role="status" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
        <b className="font-semibold">{heading}.</b> You are not showing on {view.label} yet. These steps get you there.
      </div>
      {view.steps.find ? <FindCard view={view} network={network} refresh={refresh} /> : null}
      {view.steps.draft ? <DraftCard view={view} network={network} refresh={refresh} /> : null}
      {view.steps.create ? <CreateCard view={view} network={network} refresh={refresh} /> : null}
      {wantsCheck ? vQ.isError ? <ErrorState what="how the check stands" reason={errText(vQ.error)} onRetry={() => void vQ.refetch()} /> : vQ.isPending ? <LoadingState shape="list" label="Reading how the check stands" /> : <VerifyCard view={view} network={network} read={read} refresh={refresh} /> : null}
      <WaitCard view={view} verified={verified === true} />
    </div>
  );
}

/** The page at `/dashboard/presence/setup`: the same screens, reachable by address. */
export function PresenceSetupPage({ scope }: { scope: PresenceScope }) {
  const network = scope.panelNetwork;
  const viewQ = useSetupView(network, scope.panelsReady);
  if (viewQ.isError) return <ErrorState what="the setup steps" reason={errText(viewQ.error)} onRetry={() => void viewQ.refetch()} />;
  if (viewQ.isPending) return <LoadingState shape="tiles" label="Loading the setup steps" />;
  return <PresenceSetup network={network} view={viewQ.data} />;
}
