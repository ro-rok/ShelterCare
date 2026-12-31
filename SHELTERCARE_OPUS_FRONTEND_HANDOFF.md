# ShelterCare — Opus frontend handoff

This document is the frozen backend contract for the frontend redesign. The backend
is considered frozen for frontend implementation: the Stage 4 acceptance report in
`SHELTERCARE_STAGE4_HANDOFF.md` records the evidence. **You may implement any visual
and interaction design inside these contracts. You may not change backend behavior,
and no contract change is needed to build the product.**

The owner is evaluating several visual design concepts; this document deliberately
says nothing about aesthetics.

## 1. What you may and may not do

**You may:**
- Restructure every page, component, hook and client-side data flow.
- Choose component libraries, styling systems, layout, motion and interaction patterns.
- Reorganize client-side state management.
- Rewrite the demo frontend (the demo contracts in §8 are the constraint).
- Fix the 32 documented lint warnings (§9) as part of the rewrite.

**You may not:**
- Change endpoint shapes, add endpoints, or weaken validation/authorization — the
  backend is frozen. If a screen seems to need a contract change, that is a design
  bug: re-read this document first, then escalate rather than working around it.
- Bypass the documented idempotency or versioning rules because they are inconvenient.
- Import server-only modules into the demo bundle (§8).
- Disable or suppress ESLint rules to make warnings go away (§9).
- Add AI features.

## 2. Platform facts that shape the design

- Next.js 16.5.3 App Router, React 19.3.x, TypeScript strict, Mongoose 9.
- Serverless deployment (Vercel): no long-running processes, no guaranteed instance
  affinity, cold starts exist. All backend work is per-request or cron-invoked.
- Operational calendar is **Asia/Kolkata** with no DST; persisted calendar dates are
  `00:00:00.000Z` of the shelter day; instants are UTC ISO strings.
- All API responses carry `Cache-Control: no-store` and an `X-Request-Id` header.
- Error responses are JSON: `{ message, code, ...details? }` with `issues` for zod
  validation failures (`{ field, problem }`, at most 10).

## 3. Authentication and session contract

| endpoint | method | access | notes |
|---|---|---|---|
| `/api/auth/login` | POST | public | body `{ email, password }` → `{ user }`, sets cookie |
| `/api/auth/logout` | POST | public | clears the session |
| `/api/auth/me` | GET | optional | `{ user }` or `401` shape below |
| `/api/auth/register` | POST | public | first administrator only; disabled afterwards |

- Session cookie `sc_session`: `HttpOnly; SameSite=Lax; Secure` in production; 7 days.
- Revocation is server-side: role changes, disabling, and password resets invalidate
  sessions immediately. **The client must treat any 401 as signed-out** and any 403
  as a permission denial that can appear after a role change — refetch `me` rather
  than caching permissions forever.
- CSRF: mutations are same-origin enforced. The client needs no token, but a
  cross-origin fetch will fail — never embed the API in third-party contexts.
- Login failure is deliberately uniform (`INVALID_CREDENTIALS`, 401) and rate-limited
  per account+network (`429` with `Retry-After`); surface the retry hint.

```json
// GET /api/auth/me — signed in
{ "user": { "_id": "665f…", "name": "Dr. Asha", "email": "asha@example.org", "designation": "doctor", "is_admin": true } }
// error shape (all endpoints)
{ "message": "Sign in to continue", "code": "UNAUTHENTICATED" }
```

## 4. Roles and permission matrix

`is_admin` is meaningful only for doctors: an administrator-doctor. The matrix:

| permission | paravet | doctor | admin-doctor |
|---|:-:|:-:|:-:|
| `case:read` | ✓ | ✓ | ✓ |
| `case:admit` | ✓* | ✓ | ✓ |
| `case:update` | ✓* | ✓ | ✓ |
| `treatment:record` | ✓ | ✓ | ✓ |
| `media:upload` | ✓ | ✓ | ✓ |
| `document:read` | ✓ | ✓ | ✓ |
| `case:correct` | ✓ demographics only | ✓ | ✓ |
| `case:transfer` | – | ✓ | ✓ |
| `case:close` | – | ✓ | ✓ |
| `document:detach` | – | ✓ | ✓ |
| `audit:case` | – | ✓ | ✓ |
| `case:archive` | – | – | ✓ |
| `case:reopen` | – | – | ✓ |
| `audit:admin` | – | – | ✓ |
| `staff:manage` | – | – | ✓ |
| `notification:send` | – | – | ✓ |
| `notification:manage` | – | – | ✓ |

\* restricted per field — see §5. The backend is authoritative in all cases; client
permission checks are UX-only. Hide affordances the role cannot use, but always
handle a 403 gracefully anyway (roles can change mid-session).

## 5. Field-level mutation rules

These are enforced server-side; mirror them in form design so users are not surprised.

- **Server-controlled (never client-settable):** `status`, transfer linkage,
  `treatments`, actor fields, `version`, audit timestamps, archive metadata, `caseId`.
- **Admission-only:** `caseType`, `admissionDate`, `abcCase` — set once at admission;
  later changes do not exist as product operations.
- **Doctor update fields:** profile (`name, tokenNumber, age, gender,
  identificationMark, microchipped, microchipNumber`), logistics (`pickupLocality,
  reporter, feederName, feederContact, pickupCabDriver, kennelCluster, pickupBy,
  dropBackBy, gpsPickupLocationPhoto, gpsDropLocationPhoto, lastFeedingTime,
  lastDripTime, photos, prescriptionImages`), clinical (`vaccination,
  vaccinationDate, health, generalCondition, severity, remarks, bloodTest,
  surgeryTime, prescription, prescriptionPdfs, remarksPending, earNotching`).
- **Paravet update fields:** logistics + demographic profile fields (`name, age,
  gender, identificationMark`) only. `photos`/`prescriptionImages` are **append-only**
  for paravets — they may add entries, never remove or reorder.
- **Paravet restricted at admission:** `remarks, prescription, prescriptionPdfs,
  surgeryTime, vaccinationDate, dropBackBy` — a paravet admission containing any of
  these is rejected outright (`FIELD_PERMISSION`, 403), not partially applied.
- **Corrections** (`POST /api/dogs/:id/correct`): doctors may correct profile fields;
  paravets only the four demographic fields. Corrections are audited with before/after.
- **Personal data** (`reporter, feederName, feederContact`): audit events record that
  they changed, never the values — do not look for them in audit history.

## 6. Case lifecycle and versioned mutations

```
admission ──▶ active ──▶ released ─┐
              │  └────▶ deceased ──┤
              │                    ▼
              │              (admin) reopen ──▶ active (closure preserved in closureHistory)
              ├── ABC only: transfer-to-ipd ──▶ source becomes moved-to-ipd (terminal),
              │                                 successor episode created (moved-from-abc)
              └── admin: archive (terminal for operations; records never deleted)
```

- **Every mutation of a case requires `expectedVersion`** (integer, from the record's
  `version`). A stale write fails with `409 VERSION_CONFLICT` and the client must
  refetch before retrying — never auto-retry with an incremented guess. Design forms
  to carry the version they read, and treat conflicts as a first-class UX state
  ("this record changed while you were editing").
- Terminal states reject ordinary updates: released/deceased cases accept only
  audited treatment corrections (doctor) and reopening (admin). Archived records are
  read-only. Transfer sources (`moved-to-ipd`) are terminal — the successor continues
  the animal's care.
- `caseId` is the logical case across episodes (transfer successor shares it);
  record `_id` is the physical episode. Both appear in responses — use `_id` for
  record operations and `caseId` for display continuity.

### Mutation endpoints (all need `expectedVersion` and return the updated record)

| endpoint | method | permission | extra body fields |
|---|---|---|---|
| `/api/dogs/:id` | PUT | `case:update` | any permitted fields |
| `/api/dogs/:id/correct` | POST | `case:correct` | profile fields |
| `/api/dogs/:id/release` | POST | `case:close` | `releaseDate?` |
| `/api/dogs/:id/deceased` | POST | `case:close` | `date`, `cause` |
| `/api/dogs/:id/reopen` | POST | `case:reopen` | `reason` (min length), `confirmation: "REOPEN"` |
| `/api/dogs/:id/archive` | POST | `case:archive` | `reason` |
| `/api/dogs/:id/transfer-to-ipd` | POST | `case:transfer` | `severity` — plus `Idempotency-Key` header |
| `/api/dogs/:id/treatments` | POST | `treatment:record` | `text`, optional `date` (today only) |
| `/api/dogs/:id/treatments/correct` | POST | doctor | `date`, `text`, `reason`, optional `entryId` |

## 7. Idempotency contract

- **Admission** (`POST /api/dogs`) and **transfer** require an `Idempotency-Key`
  header, 16–100 characters, unique per logical operation (a crypto-random UUID per
  form instance is correct). Behavior:
  - first success: `201` with the created record;
  - exact same key + same payload replayed: `200` with the **same** record and an
    `Idempotent-Replay: true` header;
  - same key + different payload: `409 IDEMPOTENCY_KEY_REUSED` — a client bug; do not
    retry silently.
  - The correct UX: disable double-submit, keep the key stable across automatic
    retries of the *same* submission, mint a new key only when the user starts a
    genuinely new operation.
- **Document uploads** follow the same pattern (`Idempotency-Key` per file selection).
- **Manual notifications** (`POST /api/notify`) also require one; the response is 202
  with the queued jobs — nothing is ever sent synchronously.

## 8. Reads, search and pagination

| endpoint | access | shape |
|---|---|---|
| `GET /api/dogs` | case:read | `{ items, total, page, pages }` |
| `GET /api/dogs/:id` | case:read | full record |
| `GET /api/dogs/stats` | case:read | `{ ipdOpdActive, abcActive, totalActive, total, severe, recovered, abcSuccess }` |
| `GET /api/dogs/pending-treatments` | case:read | `{ count, dogs: [{ _id, name, tokenNumber, caseType, admissionDate, missingCount }] }` |

- List query params: `page` (≤10000), `limit` (≤50, default 12), `condition`,
  `severity`, `status` (`active|released|deceased|moved-to-ipd`), `vaccination`,
  `caseType`, `reporter`, `q`, `admissionFrom`, `admissionTo`,
  `sort` (comma list of `createdAt|admissionDate|severity|name` with `:asc|:desc`).
- `q` is a case-insensitive **substring** match on name and pickup locality, max 100
  chars. It is a scan by design; do not build typeahead that fires per keystroke —
  debounce at minimum.
- **`missingCount` note:** Stage 3 returned `missingDates` (array). Stage 4 returns
  the count only. Per-day detail belongs to the treatment timeline on the case page.
- The pending-treatments badge contract: it is a poll target (30 s) that hidden tabs
  skip. A redesign may keep polling, switch to refresh-on-focus plus manual refresh,
  or use a longer interval — but must not poll faster than 30 s per tab or introduce
  websockets/push infrastructure.

## 9. Documents

- New document references are opaque `doc:<32 lowercase hex>` strings stored in the
  record's media fields. Rendering resolves them through
  `GET /api/documents/:documentId/content` which **redirects** to a short-lived
  (~60 s) private download URL. `<img src>` works directly with cookies; do not
  extract or cache the redirect target — refetch when it expires.
- Metadata: `GET /api/documents/:documentId` (document:read) — never includes the
  provider path or any credential material.
- Upload: `POST /api/dogs/:id/documents` — multipart, **one file**, ≤ 3 MB,
  JPEG/PNG/GIF/WebP/PDF, `Idempotency-Key` per file. Fields: `field` (one of
  `photos, prescriptionImages, prescriptionPdfs, bloodTest.reports,
  gpsPickupLocationPhoto, gpsDropLocationPhoto`) — server enforces per-category caps
  (photos 20, prescription images 20, prescription PDFs 10, blood reports 10, GPS
  one each, 50 total per case) and a per-actor rate limit (12 uploads / 10 min).
  Validation failures: `415`/`422`-class codes `UNSUPPORTED_TYPE`,
  `INVALID_CONTENT`, `TOO_LARGE`; limit failures `409 DOCUMENT_LIMIT`; rate `429`.
- Detach: `POST /api/documents/:documentId/detach` — doctor+ only — body
  `{ expectedVersion, reason (≥5 chars), confirmation: "DETACH" }`. Legacy URL
  detachment (pre-registry records): `POST /api/dogs/:id/documents/detach-legacy`
  with `{ expectedVersion, field, url, reason, confirmation: "DETACH" }`.
- Detached documents keep their metadata but their content is no longer served;
  ordinary users cannot distinguish them from missing ones.
- **Reconciliation** (`POST /api/documents/reconcile`, admin) is dry-run by default —
  it is a diagnostic surface, not a user workflow.

## 10. Notifications

Job states: `pending → claimed → (simulated | retryable | failed | uncertain | cancelled)`.
`uncertain` means the provider outcome is unknowable — it requires operator judgement,
never automatic blind retry.

| endpoint | access | notes |
|---|---|---|
| `GET /api/notifications/jobs` | notification:manage | `?page&limit&status&type&caseId` → `{ items, total, page, pages, limit }` |
| `GET /api/notifications/jobs/:id` | notification:manage | detail incl. last-10 attempt history |
| `POST …/jobs/:id/cancel` | notification:manage | `{ reason }` — only pending/retryable/uncertain; `409 JOB_ACTIVE` if claimed |
| `POST …/jobs/:id/requeue` | notification:manage | `{ reason }` — failed/uncertain only, never resets attempts |
| `POST /api/notify` | notification:send | `{ message, simulatedOutcome? }` + Idempotency-Key → `202` jobs |
| `POST /api/notify/run` | notification:manage | operator-run worker drain (bounded) |

- Recipients are server-resolved administrator-doctors; the client **cannot** choose
  recipients and the API never exposes contact details — only recipient names/userIds.
- `simulatedOutcome` (`success|retryable-failure|permanent-failure|ambiguous|timeout|
  retryable-then-success`) exists because real delivery is disabled everywhere; it is
  how the demo and tests exercise the lifecycle. Presenting it as "simulate" UI is
  appropriate; do not imply real messaging exists.
- Cron endpoints (`/api/reminders`, worker run) use the separate `x-cron-secret`
  channel — not part of the interactive UI.

## 11. Audit history

- `GET /api/dogs/:id/audit` (audit:case): paginated `{ items, total, page, pages,
  limit }`, newest first, `?operation&actorId&from&to` filters. Covers the logical
  case across transfer episodes.
- `GET /api/audit/admin` (audit:admin): staff/security events only.
- Event shape: `{ id, recordType, recordId, caseId?, operation, actor{userId,name,
  role}, at, reason?, changes }`. `changes` is privacy-preserving: personal-contact
  values are `{ redacted: true }`, long arrays truncate with an omission marker, and
  secret-shaped keys are never present. Render it as given — do not attempt to
  reconstruct values.
- Operations vocabulary includes `case.admit, case.update, case.correct-demographics,
  case.release, case.deceased, case.reopen, case.archive, case.transfer-in,
  case.transfer-out, treatment.record, treatment.correct, document.attach,
  document.detach, document.detach-legacy, notification.cancel, notification.requeue,
  notification.manual, staff.*, security.*` — design the filter vocabulary around
  operation families rather than hardcoding every value.

## 12. Staff management (admin)

`GET/POST /api/users/paravets`, `POST /api/users/paravets/reset` (credential reset),
`POST /api/users/:id/access` (disable/enable), `POST /api/users/:id/notification`
(destination/preferences). All admin-only, all audited. Never expose password hashes
or notification destinations in list responses — destinations are write-only.

## 13. Demo architecture contract

The public demo is a **separate static build** (`demo/`, Vite) with browser-local
state. These constraints are architectural, not cosmetic:

- Demo code must not import server modules, use production env vars, or call the
  production API. `npm run check:demo` enforces import isolation in CI.
- Persistence is versioned localStorage (`sheltercare.public-demo.v1`) with schema
  validation, corruption quarantine, size bounds, an explicit reset, and graceful
  degradation when storage is blocked or full.
- Role switching is simulated and clearly labeled; it must never be presented as
  authentication.
- Documents are bundled synthetic fixtures; no uploads leave the browser, no large
  binaries persist. Notifications simulate deterministically.
- The demo must not claim real transactions, delivery, or privacy. Label simulated
  behavior in the UI where a reasonable observer could confuse it for production.
- The demo adapter interface (the seam you design against) is `demo/src/demo/`
  `actions.ts` + `storage.ts` + `types.ts`: a small typed surface of actions
  (admit, correct, record treatment, transfer, release, reopen, detach, schedule/run/
  cancel/requeue notification, reset) over a versioned state tree. The production
  adapter is the HTTP API above. Keep both behind one UI-level interface so the
  redesign can share screens.

## 14. Surfaces requiring redesign and acceptance tests

Surfaces: dashboard, animal register, admission form, animal detail, treatment
timeline, document management, transfer workflow, closure/reopening, staff
management, audit history, notification management, demo role switching, demo reset
and storage-error handling.

Required acceptance coverage (browser-level, synthetic):
1. Sign-in/out and role-appropriate navigation for all three roles.
2. Admission with idempotency behavior (double-submit produces one case).
3. Version-conflict UX: edit stale record → conflict copy → refetch path.
4. Treatment recording + correction with locked-past rules.
5. Transfer flow end-to-end with successor linkage.
6. Reopen flow with confirmation + reason, closure history visible.
7. Document upload progress/idempotent retry, caps and type errors surfaced,
   detach with mandatory reason.
8. Notification list/cancel/requeue states incl. `JOB_ACTIVE` conflict copy.
9. Audit history pagination and redaction rendering.
10. Demo: first-visit seeding, persistence across reload, reset, corruption recovery,
    storage-blocked fallback, zero network calls to production origins.

## 15. The 31 lint warnings and how to resolve them

All 31 are warnings (0 errors). Categories and correct resolutions — **do not
suppress rules**:

- **setState-in-effect (react-compiler, ~15 occurrences)** across `DashboardStats`,
  `ClientOnly`, `ClientWrapper`, `EditDogForm`, `FilterBar`, `Loader`,
  `NotificationBadge`, `ThemeToggle`, `app/page`, `AbcForm`, `useCaseForm`,
  `utils/notifications`. Correct fix: derive state during render where possible, or
  perform genuinely external synchronization in the effect with the documented
  pattern; most of these vanish naturally in a redesign that uses proper data
  fetching (SWR/react-query or server components) instead of effect-driven mirroring.
- **`react-hooks/exhaustive-deps` (5)** in `DashboardStats` (3), `AnalyticsBar` (1),
  `hooks/useApi.ts` (1). Correct fix: make fetch callbacks stable with `useCallback`
  or move them inside the effect; never silence.
- **`@typescript-eslint/no-explicit-any` (8)** in `utils/notifications.ts` (3),
  `IpdOpdForm` (2), `AbcForm` (2), `hooks/useApi.ts` (2 — counted once). Correct fix:
  the domain types exist (`DogDocument`, service shapes) — type the boundaries.
- **`@next/next/no-location-assign-relative-destination` (4)** in `app/login/page`,
  `AuthGuard`, `Header`, `lib/client/api.ts`. Correct fix: `useRouter().push` /
  `redirect()`.
- **unused vars (1)** in `app/admit/page.tsx`. Correct fix: delete the dead binding.
  (`ExampleUsage.tsx` itself was removed in Stage 4 as dead showcase code.)

## 16. Known backend limitations the design should respect

- Vercel Hobby cron fires at most once daily within the scheduled UTC hour; reminder
  delivery timing is best-effort, not exact. Do not promise minute-level reminders
  in copy.
- Private download URLs expire (~60 s) — long-open lightboxes should refetch rather
  than assume permanence.
- Legacy public Cloudinary URLs exist in unmigrated historical records; they render
  directly. New references are `doc:` ids. Render both; never construct URLs.
- Real WhatsApp delivery does not exist anywhere; all notification UI is about the
  job lifecycle.
