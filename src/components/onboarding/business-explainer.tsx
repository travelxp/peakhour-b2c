/**
 * Explains what a "Business" is in Peakhour and why channels are scoped to one
 * Business. The isolation is a TECHNOLOGICAL boundary (each Business keeps its
 * own knowledge / workflow / learnings so its AI stays sharp and on-brand) —
 * NOT a paywall. Shown on the add-business flow, closed: it answers a question
 * some people have, and open it pushed the form's page past a laptop's height.
 */
const POINTS = [
  {
    title: "Its own brain",
    body: "Each Business keeps its own knowledge, brand voice, workflow and learnings. Nothing bleeds between them.",
  },
  {
    title: "Same-Business channels only",
    body: "A channel that belongs to a different Business can't be attached. That protects each Business's brain. It is not a paywall.",
  },
  {
    title: "Add one anytime",
    body: "Running another brand, store or client? Each Business beyond your first is bought on its own plan.",
  },
];

export function BusinessExplainer() {
  return (
    <details className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">
      <summary className="cursor-pointer font-semibold">What&apos;s a Business in Peakhour?</summary>
      <p className="mt-2.5 text-[13px] text-muted-foreground">
        A Business is one brand&apos;s workspace. Keep each brand, store or client in its own Business so their data and AI never mix.
      </p>
      <div className="mt-3 mb-1 grid gap-3.5 text-xs text-muted-foreground sm:grid-cols-3">
        {POINTS.map((p) => (
          <div key={p.title}>
            <p className="mb-0.5 text-[13px] font-semibold text-foreground">{p.title}</p>
            <p>{p.body}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
