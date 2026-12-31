# API and role permissions

This is the Stage 3 server contract. The browser UI is intentionally small; the backend remains the authorization boundary even when a button is hidden.

## Common rules

- Sessions use the HTTP-only ShelterCare cookie. `POST /api/auth/login` and `/logout` are public; every other application route requires a signed-in, enabled account.
- Non-GET application requests must have the application origin. `Content-Type: application/json` is required for JSON commands and bodies are limited to 64 KiB.
- Record commands are optimistic-concurrency commands: send the integer `expectedVersion` returned when the record was read. A stale value returns `409 VERSION_CONFLICT`; the client must reload instead of retrying blindly.
- Successful write commands return the public record. Treatment and transfer commands wrap it as documented below. Secrets, password hashes, session tokens and audit internals are never returned.
- Error responses are `{ "message": string, "code": string, ... }` with `400` validation, `401` unauthenticated, `403` unauthorized/locked past data, `404` missing, `409` state/version/idempotency conflict, `413` too large, `415` wrong media type, `429` rate limited, or `503` not configured. `X-Request-Id` identifies the request without exposing internals.
- Dates and times follow `lib/domain/calendar.ts`: the operational calendar is Asia/Kolkata; instants are UTC; a calendar day is stored as `00:00Z` of that shelter day.

## Role matrix

| Capability | Administrator doctor | Doctor | Paravet |
|---|:-:|:-:|:-:|
| Read cases and dashboard data | yes | yes | yes |
| Admit cases | yes | yes | yes, restricted clinical inputs rejected |
| Update open-case logistics, feeding/drip times | yes | yes | yes |
| Correct name, age, gender, identification mark after admission | yes | yes | yes |
| Upload animal photos, prescription images and GPS photos | yes | yes | yes |
| Upload prescription PDFs and blood-test reports | yes | yes | no |
| Read authorized case documents | yes | yes | yes |
| Detach incorrectly associated documents | yes | yes | no |
| Record today's treatment | yes | yes | yes |
| Edit clinical fields on an open case | yes | yes | no |
| Historical treatment/case corrections | yes | yes | no |
| ABC-to-IPD transfer | yes | yes | no |
| Release or mark deceased | yes | yes | no |
| View case audit history | yes | yes | no |
| Archive | yes | no | no |
| Reopen a mistaken closure | yes | no | no |
| View staff/security audit history | yes | no | no |
| Create/reset/revoke staff | yes | no | no |
| Queue manual simulated notifications | yes | no | no |
| View/cancel/requeue notification jobs | yes | no | no |
| Configure staff notification eligibility/destination | yes | no | no |

`case:update` is additionally field-scoped in `lib/domain/fields.ts`. A paravet's permitted update fields are the logistics fields plus exactly `name`, `age`, `gender`, and `identificationMark`. A request mixing those permitted fields with any clinical or otherwise forbidden field is rejected as a whole; it is never partially applied.

## Admissions

`POST /api/dogs`

Headers: `Idempotency-Key: <16-100 characters using A-Z a-z 0-9 _ ->`

Body: the admission fields defined by `createCaseSchema`. `caseType` is `ipd-opd` or `abc`. ABC admissions require `tokenNumber` and `admissionDate`. The server computes severity from general condition; clients must not treat a supplied severity as authoritative.

Responses:

- `201` with the created public record for a first successful submission.
- `200` with the identical stored response and `Idempotent-Replay: true` when the same authenticated actor repeats the same key with an equivalent normalized request.
- `409 IDEMPOTENCY_KEY_REUSED` when the same actor reuses the key with a different request. Keys are scoped to the actor; unrelated admissions and merely similar animals are not deduplicated.
- `400`/`403` validation or role errors.

The admission, its first audit event and the idempotency record commit atomically. A client that does not receive a response must retry with the same key and equivalent body. The key must remain associated with one user-initiated admission attempt; generate a new key only for an intentionally different admission. Submit controls must be disabled while the request is in flight.

## Ordinary case reads and updates

- `GET /api/dogs` — bounded, validated listing. Supported query fields are enforced by `listQuerySchema`; archived records are always excluded from this working-list endpoint; an archived record can still be read by id for audit and administrative review.
- `GET /api/dogs/:id` — public case record.
- `PUT /api/dogs/:id` — ordinary edits to an open case. Body is `{ expectedVersion, ...changedFields }`.

Ordinary edits cannot change `status`, closure data, transfer linkage, treatments, case identity, actor metadata, version, or archive metadata. Changing `generalCondition` recomputes severity in the same transaction. Personal contact changes are audited as changed/redacted rather than storing values in audit history.

New media entries must be opaque registered document references (`doc:<32 hex>`) produced by the document-upload endpoints. Legacy HTTPS Cloudinary URLs already stored on a record are preserved when the record is edited, but new external URLs—including new direct Cloudinary URLs—are rejected. No stored document reference—registered or legacy—can be removed through this ordinary update route; use the audited registered or legacy detachment endpoint.

## Treatment commands

`POST /api/dogs/:id/treatments`

```json
{ "expectedVersion": 3, "text": "Medication and observation", "date": "2026-12-27" }
```

`date` is optional and, when present, must be today's shelter date. Past entries cannot be overwritten through this route. Returns:

```json
{ "success": true, "treatment": { "entryId": "...", "date": "...", "text": "...", "revision": 1 }, "record": { } }
```

Legacy undated entries remain visible as undated entries. They are not given fabricated dates and do not block today's entry.

`POST /api/dogs/:id/treatments/correct` (doctor or administrator doctor)

```json
{ "expectedVersion": 3, "entryId": "optional-when-ambiguous", "date": "2026-12-20", "text": "Corrected text", "reason": "Wrong medicine typed" }
```

The original author is retained; corrector and correction time are added. If several entries share the date, `409 AMBIGUOUS_ENTRY` requires `entryId`. Missing entries inside the episode are marked `lateEntry`.

## Closure, transfer, correction, archive and reopening

All bodies include `expectedVersion`.

- `POST /api/dogs/:id/release` — doctor; optional `releaseDate`, `dropBackBy`, `vaccinationDate`.
- `POST /api/dogs/:id/deceased` — doctor; required `cause`, optional `date`.
- `POST /api/dogs/:id/transfer-to-ipd` — doctor; body `{ expectedVersion, severity }` and an `Idempotency-Key` header. Returns `{ success, abcRecord, ipdRecord, replayed? }`. Unique database indexes permit at most one IPD successor per ABC episode.
- `POST /api/dogs/:id/correct` — doctor; body `{ expectedVersion, reason, changes }`. This is for historical mistakes on unarchived records and never changes status or transfer linkage.
- `POST /api/dogs/:id/archive` — administrator doctor; body `{ expectedVersion, reason }`. Archival is non-destructive and audited.

### Reopening a mistaken closure

`POST /api/dogs/:id/reopen` — administrator doctor only.

```json
{
  "expectedVersion": 7,
  "reason": "The wrong dog was marked released",
  "confirmation": "REOPEN"
}
```

`confirmation` must be exactly `REOPEN`. The command is an administrative record correction, not a veterinary judgment. It:

- runs in one transaction with its `case.reopen` audit event;
- preserves the original `case.release`/`case.deceased` audit events and copies closure details into `closureHistory` before clearing active closure fields;
- resumes the original `caseType` and sets `status` to `active`;
- rejects archived records, transferred historical ABC episodes, stale versions, and a reopen that would conflict with an active successor or linked episode;
- returns `409` for competing state transitions. Clients should reload and display the current state rather than retrying automatically.

## Audit history

Responses have stable descending ordering (`at`, then `_id`) and this envelope:

```json
{
  "items": [
    {
      "id": "audit id",
      "recordType": "case",
      "recordId": "record id",
      "caseId": "shared case id",
      "operation": "case.reopen",
      "actor": { "userId": "...", "name": "...", "role": "doctor" },
      "at": "UTC timestamp",
      "reason": "optional reason",
      "changes": { "field": { "before": "...", "after": "..." } }
    }
  ],
  "total": 25,
  "page": 1,
  "pages": 1,
  "limit": 50
}
```

Query filters for both endpoints: `page` (1-10000, default 1), `limit` (1-100, default 50), `operation`, `recordId`, `actorId` (24-hex), `from`, `to`. `from` must not be after `to`. Unknown query keys and malformed values are rejected.

`GET /api/dogs/:id/audit` — doctor or administrator doctor. Scope is the whole logical case: for transferred episodes it includes both physical records through the shared `caseId`, with a legacy linked-record fallback. Personal data and any secret-looking audit keys are redacted in the response. There is no update or deletion method.

`GET /api/audit/admin` — administrator doctor only. Scope is deliberately limited to `recordType` `staff` and `security`; the additional optional `recordType` filter may be `staff` or `security`. It is not generic access to audit internals.

## Staff administration

Administrator doctor only:

- `POST /api/auth/register` — create staff. Passwords must satisfy the current length policy. The response contains no password hash.
- `GET /api/users/paravets` — staff list without password hashes. By default it lists paravets; `?all=true` includes doctors too. Disabled accounts remain visible and are marked with `disabled: true`.
- `POST /api/users/paravets/reset` — `{ userId, newPassword }`. Increments `authVersion` and deletes existing sessions, so the account is signed out everywhere. Secrets are not written to audit events.
- `POST /api/users/:id/access` — `{ disabled, reason }`. Revocation disables future authentication and existing sessions; restoration is audited. An administrator cannot revoke their own account. Concurrent administrative writes use a transaction and conflict rather than producing a partially revoked state.

## Documents

Uploads are multipart and exactly one file, maximum 3 MB. The browser-provided MIME type is not trusted; bytes and basic container structure are validated server-side. Every upload requires `Idempotency-Key` and a valid `field`:

- `photos`, `prescriptionImages`, `gpsPickupLocationPhoto`, `gpsDropLocationPhoto`: administrator doctor, doctor or paravet;
- `prescriptionPdfs`, `bloodTest.reports`: administrator doctor or doctor only.

Routes:

- `POST /api/documents` — upload an unassociated document for a later admission/case attachment; a multipart `recordId` may instead target an existing open case. Response contains an opaque `reference`, not provider identifiers. Only the uploading staff member or a doctor can later associate a still-unattached upload.
- `POST /api/dogs/:id/documents` — upload and attach to an open case in one database transaction after provider confirmation.
- `GET /api/documents/:documentId` — metadata. Case-linked available metadata is visible to staff; detached metadata is doctor/administrator-only, and unattached uploads are uploader/doctor only.
- `GET /api/documents/:documentId/content` — authorizes first, then redirects with `307` to an approximately 60-second authenticated-provider download URL. Detached/unavailable documents are denied and cache storage is disabled.
- `POST /api/documents/:documentId/detach` — doctor/administrator doctor. Body `{ expectedVersion, reason, confirmation: "DETACH" }`.
- `POST /api/dogs/:id/documents/detach-legacy` — doctor/administrator doctor exact-match correction for pre-registry public references. Body `{ expectedVersion, field, url, reason, confirmation: "DETACH" }`.
- `GET/POST /api/documents/reconcile` — cron-only bounded reconciliation. GET is always dry-run; POST is dry-run unless `?apply=true`.

Upload lifecycle errors include `409 IDEMPOTENCY_KEY_REUSED`, `409 UPLOAD_IN_PROGRESS`, `409 DOCUMENT_CASE_MISMATCH`, `409 DOCUMENT_LIMIT`, `413 TOO_LARGE`, `429 RATE_LIMITED`, `502 PROVIDER_REJECTED` and `502 PROVIDER_OUTCOME_UNKNOWN`. See `docs/DOCUMENTS.md` for recovery semantics and residual legacy-public-asset risk.

## Notification jobs

`POST /api/notify` — administrator doctor only. Requires `Idempotency-Key`; strict body is `{ message, provider: "simulated", simulatedOutcome? }`. Recipient fields are rejected. It returns `202` and queued job metadata only. `simulatedOutcome` is a test/local control and is rejected in production.

Administrator-only job management:

- `GET /api/notifications/jobs` — bounded paginated metadata. Optional strict query fields `page`, `limit`, `status`, `type`, `caseId`; unknown or malformed fields are rejected.
- `GET /api/notifications/jobs/:id` — job detail and bounded recent attempt history. Contact details and payload are not exposed.
- `POST /api/notifications/jobs/:id/cancel` — `{ reason }`; only pending/retryable/uncertain jobs.
- `POST /api/notifications/jobs/:id/requeue` — `{ reason }`; only eligible failed/uncertain jobs, without resetting attempts; jobs at `maxAttempts` are not eligible.

Recipient administration:

- `POST /api/users/:id/notification` — administrator doctor only. Body `{ enabled, destination?, reason }`, where `destination` may be omitted, `null`, or a syntactically validated operational destination. The destination is never returned or audited; audit history records only whether one is configured.

Scheduler routes fail closed without a valid random `CRON_SECRET` of at least 16 characters. They accept `Authorization: Bearer <CRON_SECRET>` (Vercel) or `x-cron-secret` (controlled local scheduler):

- `GET/POST /api/notify/run` — deterministic operational scheduling plus a bounded worker batch.
- `GET/POST /api/notifications/worker` — bounded worker batch only.
- `POST /api/reminders` — dry-run counts; sends nothing.

Stage 3 has no real provider adapter. Job success is reported as `simulated`, never as real WhatsApp delivery. Hobby-tier Vercel cron can run at most once daily within an hour window; exact-time delivery is not promised. See `docs/NOTIFICATIONS.md`.
