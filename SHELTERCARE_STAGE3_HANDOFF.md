# ShelterCare — Stage 3 handoff: secure documents, reliable notifications, isolated interactive demo

Stage 3 is complete. Nothing was pushed, deployed, migrated, or run against production data,
production credentials, a real Cloudinary account, Twilio, Meta, WhatsApp, or any shared
writable demo database. Real WhatsApp delivery remains disabled and no real provider adapter exists.

## Final identities

| Artifact | Identity |
|---|---|
| Original base commit | `70c56af244d60a172e665eea6ae3782c09a27c05` |
| Verified Stage 1 tree | `38192b14f1f2480967033cafc34dc325c6b6e1f0` |
| Verified Stage 1 patch SHA-256 | `063e22f5d9ace83461546510a682167f1eb0c6a57841492cb7385ccbc1779801` |
| Verified Stage 2 tree | `75cdc80ecee4fcfe4d00dcfc135e5a334189a086` |
| Verified Stage 2 patch SHA-256 | `b84c96df9316074f4c482f058425bbba7a9f8c1f4959e37bdaf63a58b7110634` |
| **Final Stage 3 tree** | **`f70e176ef78b53615ee6076e2bcc4067a9de998f`** |
| **Final Stage 3 patch SHA-256** | **`a371ff57e787dac455535b00cb8f8a19abc40711ad5b18d3f955fe1237992fb2`** |
| Stage 3 patch size | 494,996 bytes |

Reconstruction proof (exact tree reproduced from base + stage1 + stage2 + stage3 patches in a
clean clone) is in `deliverables/sheltercare-stage3/verification/patch-reconstruction.txt`.
The only apply warnings are the PDF specification's mandatory 20-byte xref entries in the
synthetic demo fixture; they are format-correct and intentional.

## Approved owner decisions implemented

- Doctors and administrator-doctors may detach incorrect documents with mandatory reason,
  exact `DETACH` confirmation, actor attribution, expected version and audit history; paravets cannot.
- Permanent document removal is administrator-controlled but **not implemented**: no approved
  retention policy exists, destructive provider deletion is disabled at the provider boundary,
  and even confirmed unassociated temporary uploads are report-only.
- Maximum upload size 3 MB per file, exactly one file per request, bounded per-case counts
  (50 total; 20 photos, 20 prescription images, 10 prescription PDFs, 10 blood-test reports,
  one GPS pickup/drop photo each) and bounded per-actor upload rate (12 per 10 minutes).
- Cloudinary remains the production document store, now with `authenticated` delivery for all
  new uploads and application-mediated authorization before short-lived signed download redirects.
- Persistent MongoDB notification jobs with a deterministic simulated provider; successful,
  failed, retried, cancelled and uncertain outcomes are all represented and demonstrable.
- Real WhatsApp delivery disabled everywhere; there is no real-provider adapter or enabling flag.
- Public demo is a separate static build (`demo/`, Vite) persisting only in the visitor's
  browser localStorage; no shared writable demo database; one-click simulated role switching.
- No visual frontend overhaul, no AI features, no new mandatory infrastructure, no Docker
  requirement; Vercel + Atlas free-tier compatibility preserved.

## What was built

### 1. Secure document management (`docs/DOCUMENTS.md`)

- Durable MongoDB document registry (`documents` collection): opaque public identity
  (`doc:<32 hex>`), logical-case/episode association, category, validated MIME/bytes/SHA-256,
  sanitized filename, uploader, lifecycle state (`pending-upload`, `cleanup-pending`,
  `available`, `detached`, `failed`), independent provider state (`not-contacted`, `uncertain`,
  `confirmed`), and audit references. Clients never receive provider credentials or
  unrestricted storage identifiers.
- Server-validated content: magic bytes plus container structure for JPEG/PNG/GIF/WebP and
  basic PDF structure with active-content exclusion; dimension/pixel ceilings; filename
  sanitization and extension/content consistency. Not malware scanning, and documented as such.
- Reliable upload lifecycle: durable intent before provider contact, actor-scoped idempotency
  key with canonical request hash (exact replay / 409 on key reuse), lease-fenced provider
  contact with heartbeat and 60-second provider timeout, deterministic provider identity,
  inspection-before-reupload recovery, provider confirmation persisted before the transactional
  registry+case attachment, and bounded non-destructive reconciliation.
- Private delivery: `GET /api/documents/:id/content` authorizes first, then redirects to a
  ~60-second `private_download_url`; `no-store` responses; detached/unavailable content denied;
  unattached uploads previewable only by their uploader or a doctor.
- Audited detachment removes the reference from every episode of the logical case in one
  transaction while preserving registry metadata; archived snapshots stay immutable but the
  document is globally inaccessible. Legacy public references have a separate exact-match
  detachment endpoint and are never rewritten.
- Migration diagnostics classify existing references (registered, legacy public Cloudinary,
  unsupported external, malformed) with ownership analysis; dry-run by default, writes require
  `--apply` plus matching `--confirm-db`. No real migration was performed.
- Legacy `POST /api/upload` and `/api/upload/pdf` endpoints now return `410
  UPLOAD_ENDPOINT_REMOVED` so they cannot create untracked public provider assets.

### 2. Persistent notification jobs (`docs/NOTIFICATIONS.md`)

- Durable job model with database-unique deterministic identities
  (`operational:<category>:<logicalCase>:<Asia/Kolkata day>:<recipient>`), bounded payload,
  HMAC destination fingerprint (destination itself never stored), status/attempts/lease/
  sanitized failure class/bounded attempt history.
- Scheduling limited to the verified pre-existing categories (active high-severity cases,
  due blood tests under the existing three-day rule). The day-six ABC rule was verified as a
  browser workflow cue, not a messaging schedule, and is not invented as one. Scanning is
  bounded, skips archived/transferred episodes, uses logical-case identity (transfer cannot
  duplicate a same-day reminder), and re-validates eligibility immediately before delivery.
- Serverless-correct worker: atomic conditional claiming, unique lease id/owner/expiry,
  heartbeats, stale-writer fencing on every write, bounded batches/timeouts/wall-clock budget,
  exponential backoff with deterministic jitter, interrupted-delivery recovery to a visible
  `uncertain` state rather than blind re-invocation.
- Outcomes: success is recorded as `simulated` (never `sent`); retryable/permanent failures,
  retry exhaustion, ambiguous delivery, and execution-time ineligibility (cancelled) are
  distinct and tested. Exactly-once external delivery is explicitly not claimed.
- Recipients are server-resolved enabled administrator-doctors (individual destination or
  owner-configured shared `NOTIFY_TO` fallback); revocation, opt-out and destination rotation
  are re-evaluated at execution time. Clients cannot supply recipients.
- Admin-only management APIs (list/detail/cancel/requeue with mandatory reasons, atomic
  races against workers, audit events) plus a minimal functional management page.
- Cron/worker endpoints: timing-safe bearer/`x-cron-secret` authentication, fail closed on
  missing/weak/placeholder secrets. `vercel.json` registers one free-tier-compatible daily run.

### 3. Isolated browser-local demo (`docs/DEMO.md`)

- Self-contained Vite static build with zero import-graph overlap with production server code;
  no production env vars, MongoDB, Cloudinary, messaging providers, cookies or API calls.
  Enforced by `npm run check:demo` in CI (server imports, credential names, provider hosts and
  API paths are forbidden in the bundle) and verified by instrumented browser-network inspection.
- Versioned validated localStorage store (`sheltercare.public-demo.v1`): seeds synthetic data,
  quarantines corrupted/incompatible data with bounded detail, explicit reset clearing both the
  primary and quarantine keys, quota/unavailable-storage degradation with visible messaging,
  1 MB cap, last-write-wins multi-tab semantics.
- One-click simulated role switching (paravet/doctor/admin) enforcing the production-shaped
  permission matrix locally; workflow coverage: browse/search/filter, admit, demographic
  correction with reason, treatment recording/history, ABC→IPD transfer with linked episodes,
  release, admin-only reopen, case audit history, document association/detachment with
  mandatory reasons, notification scheduler/worker with retry/failure/cancellation simulation,
  reset. Reasoned actions use inline validated inputs (min 5 characters), consistent with the
  demo action layer.
- Synthetic fixtures only (bundled SVG/PDF clearly marked synthetic); no real personal data.

### 4. Production failure behavior

Regression-tested in `tests/integration/containment.test.ts` and `unavailable.test.ts`:
database failure returns errors (never mock data); authentication failures have no mock
fallback; missing storage/notification configuration fails closed (503); legacy upload
endpoints cannot create public assets; real-looking Twilio/Meta/Cloudinary credentials in the
environment still produce only simulated jobs and zero network calls; the fake document
provider is unreachable outside `NODE_ENV=test`; synthetic seeding refuses anything but an
empty single-host local database named `*_synthetic`/`_test`/`_demo`.

## Verification results (all final, evidence in `deliverables/sheltercare-stage3/verification/`)

- Clean `npm ci`: exit 0, zero vulnerabilities at install.
- Typecheck: exit 0. ESLint: exit 0 with **0 errors, 32 warnings** (the same documented legacy
  frontend/effect-pattern warnings as Stage 2; reserved for the future overhaul).
- Unit tests: **12 files, 60 passed**. Integration tests: **11 files, 182 passed**.
  Real replica-set database tests: **8 files, 63 passed**. **Total: 305 passing, 0 failing**
  (Stage 2 baseline: 202; +103 net new tests).
- Production build: exit 0 (Next.js 16.5.3). Independent demo build: exit 0 (6 static files).
- Demo isolation scan: exit 0. Instrumented browser network inspection: zero fetch/XHR calls,
  resources limited to loopback static files, no cookies (`demo-network-requests.txt`).
- Browser smoke test covering corruption quarantine/reset, persistence across reload, role
  switching, document attach/detach with audit, ABC→IPD transfer, scheduler/worker retry
  lifecycle: all pass (`demo-browser-smoke.txt`).
- Production and full dependency audits: **0 vulnerabilities** each.
- Secret scan over files and full git history: exit 0 (one deliberately weak test fixture was
  corrected during verification so the strict scan stays strict; see `secret-scan-note.txt`).
- `git diff --check`: exit 0. Patch reconstruction: exact tree reproduced.

## Independent review (full detail: `verification/independent-review.md`)

Seven confirmed defects were found, fixed at root cause, and regression-tested:

1. Detached-document content responses leaked existence/state to paravets (uniform 404 now).
2. Worker outcome counters over-reported when a stale worker was lease-fenced.
3. Demo reset left the corrupted-storage quarantine behind.
4. Demo document attachment lacked per-category bounds aligned with production.
5. Demo storage diagnostics were unbounded.
6. Notification management UI minted a new idempotency key per retry, defeating server idempotency.
7. Fake document provider lacked resource-type namespacing (test fidelity; the incident
   confirmed the production provider-identity-mismatch defense fails closed).

Reviewed and found sound: atomic job claiming, stale-lease fencing, interrupted-delivery
recovery, ambiguous-upload retry discipline, recipient authorization/revocation, cron
authentication, demo-to-production isolation, absence of production mock fallbacks.

## Build and run instructions

### Production application

```
npm ci
npm run typecheck && npm run lint
npm run test:unit && npm run test:integration && npm run test:database
npm run build && npm start
```

Database tests start their own disposable replica set and need no external database.
CI (`.github/workflows/ci.yml`) runs the full matrix plus demo build/scan, secret scan and audits.

### Static demo

```
npm run demo:build     # outputs demo/dist (6 static files)
npm run check:demo     # isolation scan
npm run demo:preview   # local loopback preview
```

Deploy `demo/dist` as a separate static site; it needs no environment variables or serverless
functions. Do not host it on a path of the production application.

## Environment variable contracts

| Variable | Required | Contract |
|---|---|---|
| `MONGODB_URI` | production | Replica-set connection string (Atlas is one); writes use transactions. Missing → 503, never fallback data. |
| `MONGODB_DB` | optional | Database name, default `sheltercare`. |
| `JWT_SECRET` | production | ≥32 random characters, high entropy, no placeholder prefix. Sessions and the recipient-destination fingerprint fail closed without it. Rotating it invalidates queued recipient snapshots (documented). |
| `CRON_SECRET` | production | ≥16 high-entropy characters. Vercel sends `Authorization: Bearer <CRON_SECRET>`; controlled schedulers may use `x-cron-secret`. Missing/weak → 503 for all scheduler routes. |
| `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`+`CLOUDINARY_API_KEY`+`CLOUDINARY_API_SECRET` | production documents | Authenticated-delivery uploads fail closed (503) when unset. Never exposed to clients. |
| `NOTIFY_TO` | optional | Shared operational-notification fallback destination; individual staff destinations are preferred. Never returned by any API. |
| `APP_ORIGIN` | recommended | Comma-separated allowed mutation origins; CSRF/origin checking. |
| `ADMIN_PASSWORD` | tooling only | `scripts/create-admin.mjs` initial password input. |
| `SEED_PASSWORD` | tooling only | Optional fixed password for the guarded synthetic seed script. |
| `DOCUMENT_PROVIDER` | tests only | `fake` is honored exclusively when `NODE_ENV=test`; any other environment uses Cloudinary. |

No Twilio/Meta/WhatsApp variable has any effect: no code path reads them for delivery.

## Document-provider integration prerequisites (before production traffic)

1. Create/rehearse on a credentialed **staging** Cloudinary product environment first:
   upload one image and one PDF through the real flow and verify both private downloads
   succeed and public/derived access is denied. `authenticated` delivery, `raw` PDF public-id
   semantics and the `private_download_url` behavior are verified from documentation and
   unit-level URL inspection only — **not** live-verified in Stage 3.
2. Decide the migration of existing legacy public objects: inventory with
   `npm run migrate` (dry-run diagnostics), rehearse delivery-type changes on synthetic
   objects, obtain explicit owner approval, then execute in idempotent batches. Legacy public
   assets remain public until this is done; the application never claims otherwise.
3. Establish a retention policy before enabling any provider deletion. Deletion is currently
   impossible by design.
4. Note Cloudinary private-download bandwidth cost (API-path delivery, not CDN) as a Stage 4
   scale consideration; free product environments may restrict raw/PDF CDN delivery, which is
   exactly why the signed API path is used — verify in the live rehearsal.

## Notification scheduling limitations

- Hobby-tier Vercel cron runs at most once per day and only within the scheduled UTC hour;
  exact-time delivery cannot be promised. The configured schedule is daily `0 2 * * *` UTC
  (the 07:30–08:30 Asia/Kolkata window). Retries due after the daily invocation normally wait
  for the next invocation unless an operator runs the authenticated worker endpoint from a
  controlled scheduler. Tighter timing requires Vercel Schedules/Pro or another minute-level
  scheduler — a timeliness improvement, not a correctness requirement.
- Database job uniqueness is not exactly-once external messaging; ambiguous outcomes are
  visible `uncertain` jobs requiring operator judgement, which the management API surfaces.

## Real-provider verification limitations

- No live Cloudinary API call was made: upload authenticity, private download behavior and
  inspection semantics are fake-provider-tested and documentation-verified only.
- No real WhatsApp/Twilio/Meta delivery exists or was tested; the simulated provider is
  deterministic and local. The browser demo simulates the job lifecycle independently; the
  production engine is verified through real replica-set tests.

## Remaining security and operational risks

1. Older document links in pre-Stage-3 records stay unchanged until the
   approved migration happens (deployment prerequisite above).
2. Already-issued 60-second download URLs are bearer URLs until expiry; browser history,
   proxies or sharing can expose them within that window. They are never logged server-side.
3. Rotating `JWT_SECRET` makes queued notification recipient snapshots fail closed as
   `recipient-ineligible`; requeue/cancel them after rotation. A dedicated notification key is
   recommended for the future real-provider design.
4. Ambiguous direct-to-case uploads that are never retried remain `cleanup-pending` and are
   reported by reconciliation; safe automatic finalization needs the original actor context,
   so operator retry/review is the documented path. They are never auto-deleted.
5. Content validation is structural, not malware scanning; PDF active-content exclusion is
   best-effort. Do not represent it otherwise.
6. The 32 legacy ESLint warnings remain reserved for the frontend overhaul.
7. Zero-vulnerability audits are point-in-time results for this lockfile; CI re-runs them.

## Stage 4 performance and backend-review instructions

Deferred performance questions, explicitly out of Stage 3 scope:

- Operational scanning is bounded (500 candidates/scan, hard cap 1000) and correct for current
  shelter scale; reassess index design and cursor partitioning if active-case volume grows.
- Cloudinary private-download bandwidth cost vs. an authorized proxying/streaming design;
  evaluate response caching posture for images under concurrent staff use.
- Multipart uploads buffer the bounded 3 MB file in memory; a future larger-file design needs
  streaming/direct-upload architecture rather than a raised limit.
- Notification fan-out is per-recipient upserts within bounded loops; fine at current staff
  size, revisit batching if recipients grow toward the cap.
- Audit-event volume growth and archival strategy; current history APIs are paginated but the
  collection is unbounded over years.
- The pending-treatments badge polls every 30 seconds per open tab (pre-existing behavior);
  consider invalidation-based refresh in the frontend overhaul.

## Stable contracts for the future Opus/frontend session

The visual overhaul must preserve these backend-verified contracts:

1. **API surface and permissions**: `docs/API_AND_PERMISSIONS.md` is exact and test-enforced;
   any new route requires updating `tests/integration/authorization.test.ts`.
2. **Document references**: cases expose `doc:<32hex>` opaque references; render through
   `documentContentPath()` in `lib/documents/references.ts` (client-safe) which maps them to
   the authorized content endpoint and leaves legacy absolute URLs untouched. Never construct
   Cloudinary URLs client-side.
3. **Document lifecycle UX**: upload requires an `Idempotency-Key` (reuse the fingerprint-key
   pattern in `lib/client` for safe retries); detachment requires exact confirmation, reason
   ≥5 chars and the current document version; paravets never see detach controls.
4. **Versioned writes**: every case mutation carries `expectedVersion`; 409 means reload.
5. **Notification management**: admin-only; responses contain no destinations/hashes/payloads;
   cancel/requeue need reasons; uncertain jobs need explicit operator judgement messaging.
6. **Demo/production split**: production UI must never read demo localStorage or demo roles;
   the demo must never import production modules. Shared presentational components may be
   extracted in the overhaul provided the demo bundle stays statically isolated
   (`npm run check:demo` must keep passing).
7. **Error contract**: consistent `{ message, code, ...details }` shape with request ids;
   `Retry-After` on 429/selected 409s; `no-store` on all API responses.
8. **Roles**: paravet/doctor/administrator-doctor matrix in `lib/domain/policy.ts`; client
   role state is presentational only — the backend re-checks everything.

## Deferred functionality (explicit)

- Real WhatsApp/Twilio/Meta delivery adapter and live-provider verification.
- Live Cloudinary rehearsal and legacy public-asset migration.
- Retention policy and any destructive provider deletion.
- Shared production/demo component extraction and the reserved visual frontend overhaul.
- Stage 4 performance work listed above.
- Minute-level notification scheduling infrastructure (optional timeliness upgrade).
