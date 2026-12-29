# peakhour-b2c: instructions for coding agents

This is the Peakhour Console: Next.js on Vercel (Node 26), with shadcn/ui components. It is a separate product from the embedded Shopify app (peakhour-shopify). Data and decisions come from **peakhour-api**. This repo shows them, and holds as little business logic as it can.

## Commands

```bash
npm run precheck           # RUN BEFORE EVERY PUSH: tsc, lint, the repo-wide guard tests, and the tests related to your changes (a few minutes)
npm run precheck -- --fast # the guard tests and changed-file tests only (under a minute)
npm run precheck -- --budget # also the build + bundle budget (several minutes): when you touch a dashboard route or add a dependency
npx tsc --noEmit           # CI runs this
npm run lint               # eslint; CI runs this
npx vitest run src/<area>  # a subset; run this while you work
npm test                   # the whole vitest suite; CI runs this
npm run build              # next build
npm run budget             # bundle budget against the last build; CI runs this after the build
npm run budget:update      # only when a size increase is a decision you state in the PR
```

CI:

- **`test.yml`** runs tsc, lint and the suite; on a draft it runs only tsc and lint. A red PR run is usually the bundle budget (a route grew past its limit) or a repo-wide guard test (colours, type floor, locale) that scans the whole tree, so `vitest --changed` never selects it: `npm run precheck` runs the guards by name, and `--budget` the build and the budget.
- **`build-checks.yml`** runs the build, the bundle budget, and an accessibility smoke (`scripts/a11y-smoke.mjs`) against the started app. It is skipped on a draft: `gh pr ready` runs it.
- **`blocks-drift.yml`** runs weekly.

## Rules specific to this repo

- **Screens follow their approved design.** The Console Blueprint and its prototype are the spec.
  - A screen that isn't drawn there is not built.
  - When you change a page that has a design, update the design in the same piece of work.
- **Speed and quality never go backwards.**
  - The bundle budget is a ceiling.
  - Chat and Assistant speed must not regress.
- **Times use the business's time zone.** A date shown to a merchant uses the business's time zone, not the browser's.
- **Prices:** a priced action shows Peaks, rounded to the nearest 5.
- **Mutation-test the guards you write.** Scripts are `scripts/mutate-*.mjs`.
- **Sessions:**
  - Feature environments (`feature-1` to `feature-4`) use per-site cookie names.
  - A link back to the Console comes from the site that made the request.

## How the repos fit together

Peakhour is several repos that ship together:

- **peakhour-mongodb**: collection schemas (zod is the source; JSON validators and indexes are generated from it) and numbered migrations.
- **peakhour-api**: the Hono API on Vercel. It also owns the Shopify theme extension, webhooks, billing and every engine.
- **peakhour-b2c**: the Next.js Console.
- **peakhour-shopify**: the embedded Shopify app (it has its own CLAUDE.md).
- **peakhour-cms**: the internal admin.

A change that spans repos merges in this order. Wait for each step before you start the next.

1. **mongodb**: merge, then wait for the `migrate-dev` run on master to succeed.
2. **api**: merge, then check the Vercel deploy actually built. A master deploy has been missed before.
3. **b2c** and **shopify**: run `gh pr update-branch` first, then merge.

Master auto-deploys to **dev**. Production is cut by hand.

## Never without the owner's explicit instruction in this conversation

- Production migrations: `npm run migrate:*` against prod, or the `migrate-prod` workflow.
- `npm run deploy:*`, `npm run cors:*`, and any change to a `*-prod.json` config.
- Vercel project settings, Stripe endpoint configuration, and anything else shared with other people.
- Building a screen that has not been drawn and approved. Build only the approved design. A gap you find goes to the owner as a question, not into code.

## Git

- Branch from `origin/master` in a **git worktree**. The main checkouts are shared by several sessions, and other repos' tests read them.
- Stage files **by name**. Never `git add -A`, `git add .`, `git add -u`, `git stash`, `git reset --hard` or a force-push.
- Open a PR as a **draft**, and iterate there. Mark it ready (`gh pr ready`) once, when it is done.
- Before merging:
  - Have the required checks green on the head commit.
  - Merge with `gh pr merge <n> --squash --match-head-commit <sha>`.
- CodeAnt findings are in the PR comment **"CodeAnt Quality Gate Results"**, under the collapsed "View failure details".
- A worktree whose `node_modules` is a junction: remove the junction first (`cmd //c rmdir <path>\node_modules`). If you delete through it, the main checkout's packages go with it.

## Product rules (owner decisions; guard tests enforce many of them)

- **Money:**
  - The currency is **Peaks**. Merchants see "Peaks balance", never "AI credits" or "credits".
  - A job is quoted in Peaks, rounded to the nearest 5, with no ₹, £ or $ beside it.
  - Money amounts have 2 decimal places. Provider cost per unit has 4.
  - **Never absorb a provider's cost.** Every paid provider call is charged to the org in Peaks.
  - Charge for the task, not the result.
  - AI work that is free to the merchant is still attributed to an org.
- **Time:** dates and times use the **business's time zone**, never the browser's or the server's. A time zone is chosen with the shared picker.
- **Tenancy:** a session is always pinned to one org **and** one business. Every read and write on a tenant collection carries both `orgId` and `businessId`.
- **Locks and queues live in Mongo** (`plt_locks`). No Redis or Upstash.
- **One engine, thin channel adapters.** A change made for one channel (Shopify, WhatsApp, Instagram, and so on) is made in the engine for every channel. A bug report naming one channel is a test case, not the scope.
- **Work on one platform never spoils another platform or an engine** (owner, 2026-12-24). The full contract is peakhour-mongodb `docs/idea/adding-a-commerce-channel.md`, "Keeping the other platforms safe".
  - An adapter PR changes only that platform's files and its lines in the registration files. It never edits an engine or another platform's adapter.
  - If an engine must change, that is its own PR, merged first. Every existing platform behaves exactly as before, proved by tests written against today's behaviour.
  - A platform an engine doesn't know gets the safe answer (off, with a reason), never Shopify's behaviour.
  - Shopify is a live product. Work for another platform needs no Shopify app release, no new Shopify scope and no change in what a Shopify merchant sees.
- **Fix rare sequences too.** There is no "rare, accepted" residual. Fix it, with a migration if the data needs one.
- **Open questions in an approved plan:** decide them, implement them, and say what you decided. Don't stop to ask.
- **A failed read is never shown as zero.** Say it couldn't be read, and offer a retry.
- **Brand:**
  - The logo and name are the official artwork. Apps are named with their own logos (Instagram, Facebook), not "Meta".
  - The app is **Peakhour.ai**. Its plan is **Peakhour Suite**.

## Writing code here

- **Comments carry the why**: the owner's decision with its date, or the incident that caused a rule.
  - A `★` marks the line a future reader must not miss.
  - Correct a wrong comment in place.
- **Test a guard against a mutant.** A guard that cannot fail proves nothing.
- **Use real paths in test doubles.** A fake must use the route paths and shapes of the real mounted app, or it hides a wrong path.
- **Line endings are LF.** On Windows, a script that writes files must not turn them to CRLF.
