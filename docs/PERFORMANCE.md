# Performance engineering (Stage 4)

Stage 4 measures before it changes. This document describes the benchmark harness,
the workloads, the measurement methodology, and the reasoning behind every accepted
performance change. Results live in the Stage 4 verification evidence and in
`docs/BENCHMARKS.md`.

## Harness

`benchmarks/` contains a vitest-based measurement harness:

- `benchmarks/lib/dataset.ts` — deterministic synthetic workload generator.
  A fixed seed (`20261228`) produces byte-identical datasets at three scales:

  | scale  | episodes | scenario |
  |--------|---------:|----------|
  | small  |      500 | small shelter |
  | medium |    5,000 | medium historical dataset |
  | large  |   25,000 | larger historical dataset |

  These are synthetic workload scenarios, **not claims about the real shelter's size**.
  Shapes are chosen to be operationally realistic: ~88–96% of episodes are closed
  (history accumulates), ~4% active (the active caseload grows far more slowly than
  history), ~45% ABC episodes with a share of transferred source+successor pairs,
  embedded daily treatment entries scaled by episode age, ~4 audit events per episode
  across operations, document registry rows for ~30% of episodes, and notification
  jobs equivalent to a few months of simulated operation.

- `benchmarks/lib/measure.ts` — measurement at the **service boundary** (the same
  functions the API routes call; nothing is reimplemented for measurement). Exact
  database cost is captured through MongoDB's profiler: profiling runs at level 2 for
  the measured iterations, so `docsExamined`/`keysExamined`/`nreturned`/`planSummary`
  reflect the operations the service really executed — including the plans the query
  planner actually chose under load, which can differ from what `explain` predicts
  in isolation.

- `benchmarks/bench.test.ts` — runner. Each scale generates its dataset, builds the
  production index set through the same `ensureIndexes` the application uses, warms
  up, measures repetitions serially, and writes machine-readable results to
  `benchmarks/results/<label>-<scale>.json`.

Running:

```bash
BENCH_SCALES=small,medium,large BENCH_LABEL=<run-label> npx vitest run --project benchmark
```

A run over all three scales takes roughly ten minutes on the reference machine.
Benchmark runs must be exclusive: other test suites or heavy processes running at the
same time distort latency, so measurements for the report are taken with nothing else
running.

## Environment

- Node.js v22, MongoDB 8.x (`mongodb-memory-server` wiredTiger single-node replica
  set, the same configuration as the database test suite).
- Reference machine: macOS on Apple Silicon (exact model in each results file under
  `environment`).
- **These are local synthetic measurements. They are not Vercel or Atlas production
  measurements.** Latency values are noisy on a workstation; `docsExamined`,
  `keysExamined`, payload sizes and plan shapes are the primary evidence because they
  are deterministic. Latency is reported as median/p95 over repetitions and is
  meaningful only as a same-machine before/after comparison.

## Workloads

| workload | what it exercises |
|----------|-------------------|
| case-list-default-page1 | default browse page (sort createdAt desc) |
| case-list-substring-search-rare-hit / common | `q` substring search |
| case-list-filtered-active-high | filtered list |
| case-list-deep-page20 | offset pagination depth |
| dashboard-stats | the five dashboard counts |
| pending-treatments-badge | the 30-second badge poll |
| case-detail-read | single-record read |
| audit-case-history / audit-admin-history | paginated audit reads |
| notification-jobs-list | management list |
| notification-operational-scan-warm | duplicate-safe rescheduling scan |
| notification-worker-drain-50 | wall-clock time to drain 50 due jobs |
| document-registry-lookup / reconcile-dryrun | document subsystem reads |

## Search semantics and the indexing tradeoff

`q` search is a **case-insensitive substring** match over animal name and pickup
locality. Substring semantics cannot use a B-tree index except when the underlying
collation/index intersection happens to align, so a search query remains a bounded
scan: the filter still applies `archivedAt: null` first, the page size is bounded
(`limit ≤ 50`), and the count is index-covered. Options considered:

1. **Preserve substring semantics (chosen).** Search behavior does not change.
   The cost is a scan proportional to the non-archived population; at the realistic
   scale of this deployment (thousands of records, a handful of concurrent staff)
   this is single-digit milliseconds to tens of milliseconds and bounded. Pagination
   and count no longer multiply that cost because they use the covering indexes.
2. Prefix-only search would be indexable but silently drops mid-string matches —
   rejected because it changes product behavior for a benchmark win.
3. Atlas Search / Elasticsearch — rejected: paid or additional infrastructure for a
   portfolio-scale problem, explicitly out of scope.

Offset pagination is kept: page sizes are bounded and deep pages were measured; at
the target scale the skip cost is small relative to the scan itself. Cursor-based
pagination remains available as a documented future option if real deployments grow
past it.

## Index design (final)

Every list query filters `archivedAt: null` and every active-case scan filters
`archivedAt` + `status`, so those fields lead the compound indexes:

- `{ archivedAt: 1, createdAt: -1, _id: 1 }` — browse pagination (default sort) and
  index-covered counts.
- `{ archivedAt: 1, status: 1, _id: 1 }` — resumable operational scans and active-case
  keyset paging.
- `{ archivedAt: 1, status: 1, caseType: 1, transferStatus: 1, severity: 1 }` —
  dashboard counts narrow on these equalities without fetching documents.
- Pre-existing: `{ admissionDate: 1 }`, `{ caseId: 1 }`, the two unique partial transfer
  indexes (integrity constraints, kept regardless of read usage).

Removed after verifying no query uses them:

- `{ status: 1 }` — redundant: a strict prefix of `{ status: 1, admissionDate: 1 }`.
- `{ 'treatments.date': 1 }` — **multikey, never used by any query or sort**. Multikey
  maintenance costs one index entry per treatment entry on every treatment write; the
  treatment arrays are the largest growing structures in the system.
- `{ status: 1, archivedAt: 1, updatedAt: 1 }` — superseded by the compounds above
  (the Stage 3 scan it supported was replaced by keyset scanning).
- `{ status: 1, admissionDate: 1 }` — **measured dead**: `$indexStats` recorded zero
  accesses across every workload at every scale; all status queries are served by the
  archivedAt-leading compounds.
- `{ operation: 1, at: -1, _id: -1 }` on audit events — dead by construction: every
  audit read leads with `caseId`/`recordId` or `recordType`, so an operation-leading
  index can never win; audit writes are the most frequent writes in the system and
  each one maintained this index.

Because mongoose builds missing indexes but never drops them, `scripts/migrate.mjs
--apply --drop-obsolete-indexes` removes exactly this obsolete set from real databases;
it is report-only by default. The plain `{ admissionDate: 1 }` index stays: the API's
admission-date range filter does not constrain status.

## Pending treatments

Stage 3 returned `missingDates` — the full list of uncovered days since admission —
for every pending case, recomputed on every poll of every open browser tab. The array
was never consumed for its content: the only client read `.length` from it. At large
scale this produced multi-megabyte responses (measured ~8 MB at 25k synthetic episodes)
several times per minute per tab.

Stage 4 changes the response field to `missingCount` (integer). This is an intentional
contract change; the computation is arithmetic (episode length minus distinct covered
days) rather than array construction. The semantic equivalence of the count is verified
against the original logic over randomized cases in verification evidence, and the full
per-day detail remains visible in the case's treatment timeline, which is where it was
always actually read.

The browser badge additionally polls only while the tab is visible and refreshes when
the tab regains visibility, removing hidden-tab load without changing behavior.

## Notification scanning

Stage 3 scanned active cases sorted by `updatedAt` and truncated at a fixed limit.
Rows beyond the limit were never reached — cases whose `updatedAt` never advanced
starved permanently, and rows that consumed scan slots without being due made it worse.

Stage 4 uses a forward-only keyset scan (`_id` order) with a durable cursor:

- Each invocation examines at most `budgetRows` documents (default 5,000) in bounded
  pages (default 500) using a slim projection (treatment arrays are never fetched).
- Every row behind the persisted cursor has already been scanned by an earlier
  invocation of the pass cycle, so reaching the keyspace end means the whole active
  population has been covered — even when that takes several invocations.
- A completed pass resets the cursor; a cursor stranded beyond a shrinking population
  self-heals because its empty page completes the pass.
- Job identities are deterministic per day, so overlapping or repeated scans never
  duplicate a reminder.

Fan-out runs **per scan page** inside the scan visitor, so memory stays bounded at any
population size and failure semantics are exact: the visitor executes before the cursor
can advance past a page, therefore a fan-out failure aborts the scan with the cursor
still behind those rows and the next invocation re-scans and retries the same idempotent
upserts. Nothing is ever stranded behind a committed cursor. Upserts are unordered
`bulkWrite` chunks of 500. Error accounting is strict: only failures fully explained by
duplicate-key write errors (a concurrent scheduler won those rows) are tolerated;
network errors, command-level failures and any non-duplicate write error propagate.
Independent-review regression tests cover both failure classes against a real replica set.

The scan's active-case filter, the pending-treatments filter, the dashboard counts and
the worker's execution-time eligibility check all treat a missing `status` field as an
open case — matching every write path (`OPEN_CASE`). Pre-migration records predate the
status field, and the migration deliberately does not invent lifecycle state, so without
this alignment those records would have been silently absent from reminders, the badge
and the dashboard while remaining fully writable.

## Notification recipient fingerprints

Stage 3 fingerprinted recipient destinations with the session-signing secret, so
rotating `JWT_SECRET` stranded already-queued jobs as recipient-ineligible. Stage 4
introduces optional `NOTIFY_FINGERPRINT_SECRET`:

- When set, new fingerprints use it; verification accepts fingerprints made with
  **any** configured key, so jobs already queued under the old key remain deliverable.
- When unset, behavior is identical to Stage 3 (session secret), so existing
  deployments keep working unchanged.
- The variable is validated like other secrets when present: weak values fail closed.

## What was deliberately not done

- No treatments-as-separate-collection redesign. Embedded treatment entries can grow
  for very long inpatient stays; the bounded per-case volume of this application makes
  the current model correct, but a multi-year inpatient could approach document size
  limits. Recorded as a future data-model consideration, not a defect.
- No cursor pagination for the case register (see search tradeoff above).
- No process-local dashboard caching: correct under serverless multi-instance
  deployment requires shared invalidation, and the covering indexes already make the
  counts cheap. Measured evidence is in the report.
- No change to substring search semantics.
