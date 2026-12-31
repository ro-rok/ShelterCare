# ShelterCare — Stage 4 handoff: performance engineering, independent review, backend freeze

Stage 4 changed no product scope. It measured, fixed what measurement and independent
review exposed, and froze the backend contracts for the Opus frontend redesign. This
document is the entry point; every claim is backed by evidence in the repository or in
the deliverables package.

## Inputs verified before work began

| artifact | identity | status |
|---|---|---|
| original commit | `70c56af244d60a172e665eea6ae3782c09a27c05` | verified |
| Stage 3 tree | `f70e176ef78b53615ee6076e2bcc4067a9de998f` | working tree matched exactly |
| Stage 3 patch SHA-256 | `a371ff57e787dac455535b00cb8f8a19abc40711ad5b18d3f955fe1237992fb2` | verified |
| Stage 3 zip SHA-256 | `23991671ad57dac4c1f4a214884b769cbd7c08a4d99d008c6160cac9291f6fb4` | verified |
| Stage 3 baseline | 60 unit + 182 integration + 63 database = 305 passing, typecheck/lint/builds/audits clean | reproduced before any change (evidence: `deliverables/sheltercare-stage4-baseline/`) |

## What Stage 4 changed, in one paragraph

Performance: evidence-driven compound indexes replacing full-collection scans on every
browse/count path; aggregation-based dashboard counts examining zero documents; the
pending-treatments badge payload redesigned from per-day arrays to counts (8 MB → 131 KB
at 25k synthetic episodes); notification management list count restructured. Correctness:
the operational scan no longer starves rows beyond its budget (resumable keyset scanning
with a durable cursor), fan-out failures can never strand reminders behind a committed
cursor, legacy records without a `status` field are consistent across all operational
views, detachment from archived cases no longer leaves dangling references, and a
dedicated notification fingerprint secret decouples rotation from session signing.
Maintainability: dead multikey/redundant/unused indexes removed on measured evidence,
dead showcase component removed. Everything else — security model, transactional
guarantees, audit behavior, validation, demo isolation — is unchanged in semantics.

## Reading guide

- `docs/BENCHMARKS.md` — before/after measurements, honest unchanged/worsened metrics,
  interpretation. Raw results: `benchmarks/results/stage3-baseline-*.json`,
  `benchmarks/results/stage4-final-*.json`.
- `docs/PERFORMANCE.md` — harness, methodology, search/index tradeoffs, scan design,
  fingerprint migration semantics.
- `docs/REVIEW.md` — independent review: six confirmed defects (D1–D6) with severity,
  root cause, fix and regression-test evidence; verified-sound areas; audit retention
  recommendation.
- `docs/MAINTAINABILITY.md` — size metrics, dead-code removal, kept-complexity
  justification, dependency assessment.
- `SHELTERCARE_OPUS_FRONTEND_HANDOFF.md` — the frozen contract for the frontend
  redesign: endpoints, permission matrix, field rules, idempotency/versioning,
  documents, notifications, audit, demo constraints, lint-warning inventory and the
  required acceptance tests.
- Unchanged since Stage 3 and still authoritative: `docs/DOCUMENTS.md`,
  `docs/NOTIFICATIONS.md`, `docs/DEMO.md`, `docs/API_AND_PERMISSIONS.md`,
  `docs/MIGRATION.md`, `docs/STAGE3_CONTRACTS.md`.

## Contract changes since Stage 3 — exhaustive list

Exactly one intentional contract change exists:

1. `GET /api/dogs/pending-treatments` returns `missingCount` (integer) instead of
   `missingDates` (array) per entry. The array was only ever consumed for its length;
   per-day detail remains on the case's treatment timeline. The production frontend was
   updated in the same change, so no deployed inconsistency exists. **Opus: see §8 of
   the frontend handoff.**

Everything else is additive or internal: `NOTIFY_FINGERPRINT_SECRET` is optional and
backwards-compatible; the scan-state collection is internal; index changes are invisible
to clients.

## Backend freeze acceptance criteria

| criterion | status | evidence |
|---|---|---|
| no unresolved critical/high confirmed defects | **met** — nothing above medium was found; all six findings fixed or documented (D6 is a documented deployment caveat) | `docs/REVIEW.md` |
| transactional guarantees pass real database tests | **met** | database suite incl. new racing regression tests |
| new performance regressions investigated | **met** — the two apparent intermediate regressions were measurement noise; clean final measurement shows no regression; intentional scan cost documented | `docs/BENCHMARKS.md` |
| search and pagination bounded | **met** — caps enforced; tradeoffs documented | `docs/PERFORMANCE.md` |
| notification progress beyond batch limits | **met** — resumable scanning regression-tested with populations exceeding the budget | database tests |
| document association/authorization tests pass | **met** | integration + database suites |
| demo isolation passes | **met** | `check:demo`, browser evidence |
| production and demo builds pass | **met** | verification matrix |
| API and permission contracts documented | **met** | Opus handoff + API docs |
| live-provider/deployment prerequisites recorded | **met** | `docs/DOCUMENTS.md` staging rehearsal, Hobby cron note, legacy-migration prerequisites |

**The backend is frozen for frontend implementation.** Opus can build without any
backend change; if a screen seems to require one, that indicates a design
misreading, not a missing capability — escalate rather than work around.

## Environment variable contracts (final)

| variable | required | semantics |
|---|---|---|
| `MONGODB_URI` / `MONGODB_DB` | yes | database; tests never use the configured one |
| `JWT_SECRET` | yes | session signing; ≥32 chars, entropy-checked, placeholder-rejected |
| `CRON_SECRET` | yes | cron channel auth; timing-safe compared; weak values fail closed |
| `CLOUDINARY_*` | production only | document storage; the fake provider is refused in production |
| `NOTIFY_TO` | optional | shared fallback recipient destination |
| `NOTIFY_FINGERPRINT_SECRET` | optional, **new** | dedicated recipient-fingerprint key. When set: new fingerprints use it, verification accepts fingerprints from any configured key — jobs queued under `JWT_SECRET` remain deliverable. When unset: Stage 3 behavior. Rotation procedure: set the new key alongside; do not remove the old key until queued jobs drain. |
| `APP_ORIGIN` | production recommended | CSRF origin allowlist extension |
| `DOCUMENT_PROVIDER` | test/dev only | `fake` is refused when `NODE_ENV=production` |

## Deployment prerequisites unchanged since Stage 3

1. First credentialed staging deployment must rehearse one image and one PDF private
   download before production traffic (`docs/DOCUMENTS.md` §rehearsal).
2. Older document assets stay unchanged until the separately approved,
   rehearsed migration; diagnostics are dry-run inventory only.
3. Vercel Hobby cron fires at most once daily within the scheduled UTC hour; retries
   wait for the next invocation unless an operator runs the authenticated worker.
4. The obsolete-index drop is opt-in: `scripts/migrate.mjs --apply --confirm-db <db>
   --drop-obsolete-indexes` — report-only by default, exact names only.
5. No destructive deletion exists anywhere; retention is documented as a future
   owner-approved procedure in `docs/REVIEW.md`.

## Verification evidence

`deliverables/sheltercare-stage4/verification/final/` — clean install, typecheck,
lint (0 errors / 31 warnings, improved from 32), unit/integration/database suites,
both builds, demo isolation scan, both audits, secret scan, plus browser smoke
evidence. Totals and exact outputs are in `final-verification-summary.txt`.
