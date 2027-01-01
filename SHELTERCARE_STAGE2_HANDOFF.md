# ShelterCare: Stage 2 handoff

Stage 2 completes the workflow and legacy-compatibility work on top of the verified
Stage 1 security implementation. It adds administrator-audited reopening, durable
admission idempotency, broader but still tightly bounded paravet demographic correction,
authorized audit-history APIs, safer migration diagnostics, a reviewed Next.js 16 upgrade,
frontend compatibility repairs and Stage 3 contracts.

This file is part of the resulting source tree. The resulting git tree hash, patch hash,
patch application instructions and machine-generated manifest are outside the patch in
`IDENTITY.txt` and `MANIFEST.txt` in the delivery ZIP, so the handoff does not depend on
its own checksum.

## 1. Identity and boundary

| Item | Identity |
|---|---|
| Repository | `https://github.com/ro-rok/ShelterCare`, branch `main` |
| Original commit | `70c56af244d60a172e665eea6ae3782c09a27c05` |
| Verified Stage 1 tree | `38192b14f1f2480967033cafc34dc325c6b6e1f0` |
| Verified Stage 1 patch SHA-256 | `063e22f5d9ace83461546510a682167f1eb0c6a57841492cb7385ccbc1779801` |
| Stage 2 result | an uncommitted working tree derived from that Stage 1 tree |
| Stage 2 tree and patch identities | see `IDENTITY.txt` in `sheltercare-stage2.zip` |

Nothing was pushed to GitHub, deployed, or run against production data, production
credentials, Cloudinary, Twilio or Meta. Database tests use disposable local/in-memory
replica sets and invented records only.

## 2. Approved owner decisions carried through

- Single-shelter platform.
- Next.js, TypeScript, Mongoose and MongoDB.
- Vercel and Atlas free-tier compatibility.
- Existing doctor, administrator-doctor and paravet roles; no new roles.
- No AI features.
- Two linked records for ABC-to-IPD transfers.
- Asia/Kolkata operational calendar and UTC instants.
- Administrator-authorized archival rather than destructive deletion.
- Administrator-only audited reopening of mistakenly closed cases.
- Paravets may correct ordinary demographic information with audit history.
- Durable admission idempotency.
- Secure Next.js 16 upgrade investigation.
- Private Cloudinary delivery in Stage 3.
- Operational notifications only for authorized shelter staff and disabled/simulated by
  default.
- Browser-local interactive demo in Stage 3.
- Doctors can access case-specific audit history; administrator-doctors can additionally
  access staff/security audit events.
- Historical timestamp conversion requires a dry run and explicit approval.
- Frontend visual overhaul is reserved for a separate Opus session and was not done here.

## 3. Stage 1 baseline reconstruction and reproduction

The Stage 1 tree object was present locally and matched the expected identity. The packaged
Stage 1 patch and handoff were retained as delivery evidence.

Baseline reproduction results:

| Check | Result |
|---|---|
| Unit tests | 4 files, **35 passed** |
| Integration tests | 7 files, **92 passed** |
| Database tests | 3 files, **32 passed** |
| Total | **159 passed**, matching the Stage 1 report |
| Typecheck | passed in an isolated reconstruction of the Stage 1 tree |
| Production build | passed in the same isolated reconstruction |
| ESLint | 0 errors, 22 application warnings, matching the Stage 1 report |
| Production audit at baseline | 1 high + 1 moderate |
| Full audit at baseline | 2 high + 7 moderate |

One reproduction discrepancy was investigated and explained: the Stage 1 delivery archive
had initially been unpacked under `deliverables/` inside the repository. TypeScript,
ESLint and the Next build then tried to compile a second copy of some components. That
produced extra type errors and inflated lint output. This was artifact contamination, not
a Stage 1 application defect. `deliverables/` is now ignored by git, ESLint and
TypeScript; the isolated Stage 1 reconstruction passes typecheck and build. Excluding the
duplicated artifact files, the baseline lint count is exactly the reported 22 warnings.

## 4. Implemented Stage 2 functionality

### 4.1 Administrator-audited reopening

A mistaken release/deceased closure can now be corrected only through
`POST /api/dogs/[id]/reopen`.

Guarantees:

- administrator-doctor only;
- request body requires `expectedVersion`, a reason of at least five characters and the
  exact confirmation string `REOPEN`;
- archived records, active records and historical transferred ABC episodes are rejected;
- reopening restores the episode's original case type and active state;
- current closure fields are removed only after being copied into `closureHistory`;
- the original closure information is never silently erased;
- the write and audit event commit in one transaction;
- competing reopen/closure/transfer/update operations are serialized by the optimistic
  version and state predicates;
- concurrent reopens produce exactly one successful operation, one history entry and one
  audit event.

The complete response/error contract is in `docs/API_AND_PERMISSIONS.md`.

### 4.2 Paravet demographic corrections

Paravets may correct these ordinary demographic fields after admission:

- `name`
- `age`
- `gender`
- `identificationMark`

They retain existing logistics permissions such as feeding/drip times and append-only
photo/prescription-image additions. They still cannot perform clinical decisions, prescriptions,
restricted medical-field writes, correction of historical clinical records, transfer,
release, deceased transitions, archival, reopening, audit-history reads or staff
administration.

Authorization is field-level and backend-enforced. A mixed request containing even one
forbidden field is rejected rather than partially applied. Every accepted change is
attributed and audited.

### 4.3 Durable admission idempotency

`POST /api/dogs` now requires an `Idempotency-Key` header.

Guarantees:

- database-enforced uniqueness;
- key scope includes the authenticated actor;
- the stored canonical request hash normalizes object key order, dates and null/undefined
  representation;
- same actor + same key + equivalent request returns the exact stored committed response;
- same key + conflicting request returns `IDEMPOTENCY_KEY_REUSED`;
- concurrent copies create at most one animal record;
- retry after a lost response does not create a duplicate;
- creation and the admission audit event remain atomic;
- ambiguous commit outcomes are resolved by looking for the committed winner before
  surfacing failure;
- unrelated admissions are not deduplicated merely because animal names, appearance or
  demographics resemble one another.

The admission forms generate crypto-random keys, preserve keys across retries, disable
while submitting and avoid duplicate double-click creation.

### 4.4 Authorized paginated audit-history APIs

Two read-only APIs were added:

- `GET /api/dogs/[id]/audit` for doctors and administrator-doctors viewing an authorized
  case;
- `GET /api/audit/admin` for administrator-doctors viewing staff/security events.

They provide validated filters, bounded pagination, stable ordering and supporting
indexes. Responses include operation, actor, timestamp, record/case identity, relevant
sanitized changes, correction/archive/reopen reasons and transfer linkage where relevant.
They do not expose password hashes, session tokens, secrets or unnecessary personal
details. Recursive payload sanitization redacts secret-like and personal/contact keys and
bounds depth/array length. There is no update or deletion capability through these APIs.

Case history covers all episodes sharing the stable `caseId`, with fallback linkage for
legacy transfer data.

### 4.5 Legacy-date diagnostics and migration tooling

`scripts/migrate.mjs` replaces the older migration scripts. It is conservative by design:

- dry-run by default;
- `--apply` requires both `--db` and `--confirm-db`;
- normally fills only missing structural fields;
- optional transfer-status repair is explicit;
- optional legacy wall-clock conversion is explicit and requires a cut-off;
- UTC-midnight/date-only values and records after the cut-off are skipped;
- ambiguous values are reported rather than assumed;
- conversion is idempotent and writes the data change, marker and audit atomically;
- invalid values, malformed legacy document references, inconsistent transfer markers,
  duplicate successors, possible erased history, plaintext passwords and administrator
  accounts requiring review are reported without fabrication or deletion.

`docs/MIGRATION.md` now covers prerequisites, backup/restore, dry-run interpretation,
administrator recovery and the timezone decision procedure.

### 4.6 Dependency advisory remediation and Next.js 16

The final tree uses:

- Next.js 16.5.3
- React / React DOM 19.3.1
- Mongoose 9.13.6
- Zod 4.6.7
- Tailwind CSS 4.3.5
- Vitest 5.1.2 / Vite 8.4.6
- Node.js `^22.12.0` engine (verified on Node v22.23.5)

The upgrade was not performed with `npm audit fix --force`. Next 16 behavior, React
compatibility, Node requirements, ESLint flat config, route typing, build scripts,
cookies/session behavior and Vercel Node 22 support were checked. The transitive `tar`
advisory present after the initial upgrade was removed by the final dependency tree.

Final audit result: **0 vulnerabilities in both production-only and full dependency
audits**. See Section 8 for exact evidence.

### 4.7 Frontend/backend workflow compatibility repairs

The visual redesign remains out of scope. Minimal compatibility fixes were made so the
current UI no longer presents actions the backend will forbid:

- staff creation/reset/revocation pages are administrator-only presentation guards;
- clinical actions are doctor-scoped;
- reopen/archive actions are administrator-scoped;
- actions are hidden for transferred, archived or otherwise locked states;
- requests send `expectedVersion`;
- transfer uses a stable idempotency key for retries;
- create/update payloads contain only server-allowed fields;
- unsaved local edits are preserved when refreshed server data arrives;
- duplicate async button clicks are suppressed;
- admission idempotency keys use crypto randomness;
- a duplicate “Last Drip” input was removed;
- dashboard locality editing and archive labels were corrected;
- clinical controls on existing records fail closed while the user's role is loading;
- doctor-only upload/remove controls are hidden until doctor status is positively known;
- signed-out notification polling is suppressed.

The backend remains the actual authorization boundary.

## 5. Workflow invariants preserved or strengthened

- Case lifecycle remains explicit: active ABC/IPD-OPD → transferred/released/deceased,
  with archival as a separate administrator state.
- Ordinary writes, corrections, closure, transfer, archival and reopening are optimistic
  and versioned. Legacy missing versions count as zero.
- Public case responses omit internal transfer idempotency keys/hashes and MongoDB `__v`.
- Transfer is only valid for open ABC episodes and creates exactly one linked successor.
- Source update, successor creation and both audit events commit atomically.
- Unique partial database indexes enforce one successor per source and one result per
  transfer key.
- Successors copy clinical history/documents without inventing metadata and mark carried
  treatment entries with their origin.
- Historical transferred sources are locked.
- Treatment entries are server-attributed. Past days require a doctor-only audited
  correction; original authors are preserved and revisions increment.
- Legacy blank, authorless, undated or incomplete medical entries are preserved rather
  than normalized, deleted or backfilled with invented facts.
- Audit events are append-only through model hooks and are written in the same transaction
  as the operation they describe.
- Sessions are database-backed, expire, check current user state and are invalidated by
  password/access changes through `authVersion`.
- Concurrent administrator revocation is serialized so two administrators cannot mutually
  lock out all access.
- CSRF defense uses `sec-fetch-site` plus Origin/Host or explicitly configured origins.
- JSON request bodies are size-limited and strictly validated.
- Uploads are multipart-only, at most 10 MB, byte-sniffed and never fetched from arbitrary
  URLs. Newly supplied media links are restricted to HTTPS Cloudinary URLs; links already
  present on legacy records are preserved. Storage misconfiguration returns a safe 503.
- CSV export escapes spreadsheet-formula-leading cells.
- Manual notification recipients are server-controlled (`NOTIFY_TO`); callers cannot choose
  arbitrary recipients.

## 6. New and changed API contracts

The authoritative detailed contract is `docs/API_AND_PERMISSIONS.md`. Highlights:

| API | Permission | Important contract |
|---|---|---|
| `POST /api/dogs` | `case:admit` | requires `Idempotency-Key`; strict creation payload; returns 201 or exact replay |
| `PUT /api/dogs/[id]` | `case:update` | strict field-level ordinary update + `expectedVersion` |
| `POST /api/dogs/[id]/treatments` | `treatment:record` | server-attributed entry, same-day revision behavior |
| `POST /api/dogs/[id]/treatments/correct` | `treatment:correct` | doctor-only, reasoned historical correction |
| `POST /api/dogs/[id]/transfer-to-ipd` | `case:transfer` | doctor-only, `Idempotency-Key`, expected version |
| `POST /api/dogs/[id]/release` / `deceased` | `case:close` | doctor-only close operations |
| `POST /api/dogs/[id]/correct` | `case:correct` | doctor-only reasoned administrative correction |
| `POST /api/dogs/[id]/archive` | `case:archive` | administrator-only archival |
| `POST /api/dogs/[id]/reopen` | `case:reopen` | administrator-only, reasoned, confirmed reopening |
| `GET /api/dogs/[id]/audit` | `audit:case` | paginated sanitized case history |
| `GET /api/audit/admin` | `audit:admin` | paginated sanitized staff/security history |
| `GET /api/users/paravets`, reset/access routes | `staff:manage` | administrator-only staff administration |
| `POST /api/notify` | `notification:send` | administrator-only, server-controlled recipient |

Every route declares access through the shared route wrapper. Unsafe non-cron methods must
pass same-origin checks. Errors use stable codes without echoing driver/record contents.

## 7. CI and repository hygiene

`.github/workflows/ci.yml` runs on Node 22:

1. `npm ci`
2. typecheck
3. lint
4. unit tests
5. integration tests with a disposable replica set
6. database tests with a disposable replica set
7. production build
8. secret scan
9. production dependency audit at high severity
10. full dependency audit as evidence

The workflow caches the MongoDB binary used by disposable database tests. It uses no
repository secrets.

`scripts/check-secrets.mjs` scans tracked/new files and git history for credential shapes,
printing only file/rule names and never matched secret values. `.env*` and
`/deliverables/` are gitignored.

## 8. Final verification evidence

Raw outputs are in `verification/` inside the ZIP. The final tree was installed cleanly
with `npm ci` before these checks.

| Final check | Result |
|---|---|
| Clean install | exit 0 |
| Typecheck | exit 0 |
| ESLint | exit 0; **0 errors, 32 warnings** |
| Unit tests | 6 files, **40 passed** |
| Integration tests | 9 files, **116 passed** |
| Database tests | 5 files, **46 passed** |
| Total automated Vitest tests | **202 passed** |
| Production build | exit 0, Next.js 16.5.3 |
| Secret scan | exit 0; no credential patterns in 177 files or git history |
| Production dependency audit | exit 0; **0 vulnerabilities** |
| Full dependency audit | exit 0; **0 vulnerabilities** |
| HTTP transfer race probe | exit 0; 20 trials × 8 parallel requests; 20×200, 140×409, maximum **1 successor per source** |
| Synthetic browser smoke | passed; no browser-console errors in the fresh detail-page session |

The 32 lint warnings are deliberate legacy compatibility warnings, mostly React
hook/effect patterns scheduled for the reserved frontend overhaul plus a small number of
pre-existing `any`/navigation warnings. There are no lint errors. Stage 2 does not hide
them; the rules remain configured as warnings so the future frontend session must address
them consciously.

The production build prints a Cloudinary-configuration warning when build-time
environment variables are absent. This is expected in the synthetic verification
environment; uploads return a safe configuration error rather than silently pretending
to work.

No real provider operations were performed. No production database or credentials were
accessed.

## 9. Independent review outcome

A separate final review pass actively rechecked authorization, transition validity,
duplicate admission/transfer protection, partial writes, lost updates, medical-history
preservation, audit exposure, migration behavior and dependency regressions.

A real defect was found and fixed: inverse legacy transfer identifiers stored as strings
rather than ObjectIds could bypass successor detection. Transfer and reopening logic now
checks both ObjectId and string representations. Regression tests cover this.

A frontend role-loading gap was also corrected: the backend was always authoritative, but
clinical controls are now fail-closed in the browser until the signed-in user's role is
known. Finally, new media links were narrowed to the Cloudinary media host; legacy links
already stored on a record are still preserved rather than rewritten.

Further details are in `verification/independent-review.md`.

## 10. Deferred functionality and remaining risks

These items are **not implemented** in Stage 2:

1. **Private/secure documents.** Cloudinary delivery remains public. Stage 3 must implement
   private delivery, a document registry and record association, authorized upload/access,
   content validation, orphan cleanup and migration of legacy public URLs.
2. **Persistent notification jobs.** Notifications are direct/simulated in Stage 2. There
   is no durable MongoDB queue, lease, retry or provider-error classification layer.
3. **Browser-local interactive demo.** No demo adapter is implemented. The Stage 3 design
   requires synthetic localStorage data, no shared writable database, no production auth
   cookies/credentials, no production mutations and no provider calls.
4. **Frontend overhaul.** The existing UI remains visually and structurally legacy. Lint
   warnings around effect/state patterns remain for that reserved session.
5. **Operational migration approval.** The migration tooling can diagnose and perform
   conservative conversions, but no historical timestamp conversion should be applied to
   real data without a fresh backup, dry-run review and explicit owner approval.

Stage 3 implementation contracts are in `docs/STAGE3_CONTRACTS.md`. Do not describe the
above deferred items as completed.

## 11. Instructions for Stage 3

Before implementation, read:

1. this handoff;
2. `SHELTERCARE_STAGE1_HANDOFF.md`;
3. `docs/API_AND_PERMISSIONS.md`;
4. `docs/MIGRATION.md`;
5. `docs/STAGE3_CONTRACTS.md`.

Important constraints:

- Do not weaken session authentication or CSRF rules to make the browser demo easier.
- Browser-local data is untrusted and can never authorize a production operation.
- Do not create a shared writable demo database.
- Do not send real WhatsApp messages in local, test, preview or demo environments.
- Preserve legacy medical records exactly unless an explicit audited correction or an
  approved migration changes them.
- Use a disposable replica set for concurrency tests.
- Do not push or deploy without an explicit owner instruction.

## 12. Requirements for the future Opus frontend session

The frontend session should implement the documented contracts without changing backend
authorization semantics:

- role-aware but presentation-only controls;
- explicit stale-version conflict handling and refresh flow;
- stable idempotency keys across retries, not merely across one page load;
- reopening dialog with reason and exact confirmation;
- correction/archive reason collection;
- audit-history views with pagination and transfer episode linkage;
- accessible error display for stable backend error codes;
- resolution of the remaining React effect/state lint warnings;
- no visual assumption that a hidden control is a security boundary;
- preservation of unsaved demographic/logistics edits when fresher server data arrives.

Any visual redesign must remain compatible with strict backend payloads and must not post
internal fields such as versions except the documented `expectedVersion`.

## 13. Delivery contents

`sheltercare-stage2.zip` contains:

- `stage2.patch` against the verified Stage 1 tree;
- `IDENTITY.txt` with the resulting git tree hash, patch SHA-256 and reconstruction
  command;
- `MANIFEST.txt` with the changed-file status list;
- this handoff;
- copies of the Stage 2 documentation;
- the complete changed/added source tree under `files/`;
- baseline and final verification logs under `verification/`, including audits, tests,
  build, secret scan, independent review, browser smoke and the HTTP concurrency probe.

To verify reconstruction:

```bash
git checkout 70c56af244d60a172e665eea6ae3782c09a27c05
git apply --index stage1.patch   # reconstructs the verified Stage 1 tree
git apply --index stage2.patch   # then applies Stage 2
git write-tree                   # must equal the Stage 2 tree in IDENTITY.txt
```

This exact two-step reconstruction was performed in a clean temporary clone. Stage 1
reconstructed to `38192b14f1f2480967033cafc34dc325c6b6e1f0`; applying `stage2.patch` then
reconstructed the Stage 2 tree exactly. The output is preserved in
`verification/patch-reconstruction.txt`. Non-fatal whitespace warnings from the pre-existing
Stage 1 patch do not alter the resulting tree identity.
