# Stage 3 implementation contracts

Stage 3 must not weaken Stage 2 authentication, authorization, transactions or audit behavior. These are implementation contracts, not approval to connect real production providers or data.

## 1. Secure documents

### Current limitation

Photos and PDFs are uploaded to Cloudinary and case records store public URLs. Possession of a URL is enough to read the object, document identity is not independently modeled, orphaned objects are not reconciled, and legacy malformed references cannot be safely migrated without evidence.

### Target model

Create a `documents` collection as the only authoritative document registry:

```ts
{
  _id: ObjectId,
  documentId: string,              // public opaque identifier used in APIs
  caseId?: string,
  recordId?: string,
  field?: 'photos' | 'prescriptionImages' | 'bloodTest.reports' | 'prescriptionPdfs',
  kind: 'image' | 'pdf',
  provider: 'cloudinary',
  providerPublicId: string,
  resourceType: 'image' | 'raw',
  deliveryType: 'authenticated',
  sha256: string,
  bytes: number,
  mimeType: string,
  originalFilename?: string,       // store only a sanitized display name
  uploadedBy: { userId, name, role },
  uploadedAt: Date,
  attachedAt?: Date,
  detachedAt?: Date,
  orphanedAt?: Date,
  deletedAt?: Date,
  legacy?: { sourceUrl?: string, migrationStatus?: string },
  version: number
}
```

Indexes: unique `documentId`; unique provider identity; `recordId + field`; `orphanedAt` for cleanup; sha256 only if exact-duplicate detection is explicitly desired. Do not use content hashes to merge medical records across cases.

### Upload contract

Use server-mediated multipart upload or a tightly scoped signed-upload endpoint. In either design:

1. Require `media:upload` and a valid target permission.
2. Enforce small count, size and type limits. Validate magic bytes/content structure, not only `Content-Type` or extensions. Reject active content, embedded scripts, polyglot files and malformed PDFs/images.
3. Store provider objects with private/authenticated delivery. Never store a public Cloudinary URL in the case record.
4. Write the registry entry and case association in one MongoDB transaction. If provider upload succeeds but the transaction fails, mark the provider object for orphan cleanup.
5. Audit upload, attachment, detachment and deletion metadata without recording secrets.

Recommended endpoints:

- `POST /api/documents` — multipart upload; optional `recordId` and `field` for immediate attachment.
- `POST /api/dogs/:id/documents` — upload and attach to an authorized case in one transaction.
- `GET /api/documents/:documentId` — metadata only, after case authorization.
- `GET /api/documents/:documentId/content` — authorize first, then issue a very short-lived private delivery URL redirect or stream the bytes through the application. Prefer redirecting to a signed provider URL only if expiration and rotation are correctly supported; otherwise stream.
- `DELETE /api/documents/:documentId` — only if an explicit owner decision defines who may detach/delete. Do not infer deletion permission from upload permission.

### Authorization and migration

- Authorization is based on the associated case and role. Never trust a document URL, browser-local value or `recordId` supplied without checking the association.
- Orphan cleanup must be dry-run first, bounded, lease-based, and limited to objects proven unattached after a grace period. It must never delete objects merely because a legacy public URL is missing from a case.
- Legacy public URL migration requires an inventory report, dry run, exact provider lookup evidence, explicit approval, idempotent batches and rollback instructions. Preserve unverifiable references and report them; do not fabricate replacements.
- Existing public objects require a separate Cloudinary access-control migration. Changing delivery type or invalidating URLs must be rehearsed on synthetic objects.

## 2. Persistent notification jobs

### Target model

Replace direct sends with MongoDB-backed jobs:

```ts
{
  _id: ObjectId,
  jobKey: string,                  // deterministic logical key
  idempotencyKey: string,          // unique
  type: 'treatment-reminder' | 'operational-alert',
  status: 'pending' | 'claimed' | 'sending' | 'simulated' | 'sent' | 'retryable' | 'failed' | 'cancelled',
  recipients: [{ userId, name, destinationSnapshotHash, disabledAtSnapshot }],
  payload: { /* minimized operational content */ },
  payloadHash: string,
  attempts: number,
  maxAttempts: number,
  nextAttemptAt: Date,
  leaseOwner?: string,
  leaseExpiresAt?: Date,
  claimedAt?: Date,
  lastErrorClass?: 'validation' | 'auth' | 'rate-limit' | 'provider-5xx' | 'network' | 'timeout' | 'recipient-invalid' | 'unknown',
  providerMessageId?: string,
  createdAt: Date,
  updatedAt: Date
}
```

Useful unique/index combinations: unique `idempotencyKey`; `status + nextAttemptAt`; `leaseExpiresAt`; and a partial unique logical key when a reminder must exist once per case/day/type. Do not store provider tokens or complete personal contact details in payload snapshots.

### Worker semantics

1. Enqueue inside the same transaction as the business event that causes it. If that is not possible, use a deterministic idempotency key and reconcile in a dry-run-verified job.
2. Claim atomically with `findOneAndUpdate` over `status pending/retryable`, `nextAttemptAt <= now`, and absent/expired lease. Set `leaseOwner`, `leaseExpiresAt` and increment/record the claim in one write.
3. Extend leases for long sends and always release using the same lease owner/token. A crashed worker's job becomes claimable after expiry.
4. Simulated delivery is the default everywhere. Real delivery requires an explicit environment flag and provider configuration; tests and local development must never call WhatsApp.
5. Recipients are authorized, enabled shelter staff resolved server-side at enqueue/send time according to the approved notification policy. Client-supplied destinations are forbidden. Revoked staff must not continue receiving messages.
6. Classify provider failures. Retry transient network/timeouts/5xx/rate limits with bounded exponential backoff and jitter. Do not retry validation, authentication, permanently invalid recipient or policy errors. Cap attempts and surface dead jobs in an administrative report.
7. Provider send is outside the Mongo transaction, so the send itself must be idempotent: reuse provider idempotency support where available or reconcile uncertain sends before retrying.
8. Audit administrative cancellation/requeue. Do not audit secrets or message contents containing unnecessary personal details.

Recommended endpoints:

- `GET /api/notifications/jobs` — administrator only, bounded paginated operational metadata.
- `POST /api/notifications/jobs/:id/requeue` — administrator only, reason required.
- `POST /api/notifications/jobs/:id/cancel` — administrator only, reason required.
- Cron worker endpoint remains secret-protected and can only claim due jobs; it must not accept recipient or payload input.

## 3. Browser-local interactive demo

### Boundary

The demo is a separate presentation adapter over synthetic browser-local data. It is not a special production authentication mode and must never call production mutation APIs, Cloudinary, WhatsApp, or a shared writable database.

### Architecture

Create a client data-access interface behind the existing UI use cases, for example:

```ts
interface SheltercareDataAdapter {
  listCases(query): Promise<CasePage>
  getCase(id): Promise<CaseRecord>
  admit(input, idempotencyKey): Promise<CaseRecord>
  update(id, input): Promise<CaseRecord>
  recordTreatment(id, input): Promise<TreatmentResult>
  transfer(id, input, idempotencyKey): Promise<TransferResult>
  close/reopen/archive/correct(...): Promise<CaseRecord>
  auditHistory(id, query): Promise<AuditPage>
  reminders(): Promise<ReminderSummary>
}
```

Production uses the existing server adapter. Demo uses `BrowserDemoAdapter`, selected only by an explicit build/runtime demo mode and clearly labelled in the UI.

### Browser storage

- Key namespace such as `sheltercare.demo.v1` with `{ schemaVersion: 1, createdAt, cases, auditEvents, idempotencyRecords, notificationJobs }`.
- Validate every read with zod or equivalent. On missing data, seed synthetic records; on corrupted JSON or incompatible schema, quarantine the old value under a separate key and reset rather than crashing or merging unknown data.
- Provide a visible reset control that removes only demo keys.
- Implement version, idempotency and optimistic-concurrency behavior locally so the demo teaches the same API contract. Browser-local values are untrusted and can never authorize a production operation.
- Use generated synthetic names/photos/media blobs only. Do not copy real animal, staff, reporter or medical data into the demo seed.
- No production cookies or bearer tokens. Demo requests should not include credentials; production API clients should reject any demo-only header/mode.
- All reminders and notification jobs are simulated local objects. Documents are object URLs or embedded synthetic media and disappear on reset.

### Migration path

Keep the adapter narrow in Stage 3. Do not rewrite visual components while implementing it. Add contract tests that run the same adapter test-suite against mocked production semantics and the browser-local adapter where practical.

---

# Stage 3 implementation reconciliation (as built)

This section records where the final implementation deliberately differs from the forward-looking target contracts above. The implemented behavior is the authoritative contract; the sections above remain the original design input.

## Documents

- **Upload transaction shape.** The contract sketch suggested writing the registry entry and case association in one MongoDB transaction. Because the registry intent must exist *before* provider contact (to survive a crash between provider upload and database write), the implemented lifecycle is: durable non-transactional intent → lease-fenced provider contact → provider-confirmation write → one transaction for registry finalization + case reference + audit. This is strictly stronger than the sketch for the crash cases it was designed to cover.
- **Document fields.** The implementation also covers the scalar GPS pickup/drop photo fields, which the model sketch omitted; per-category maxima are enforced for every field.
- **Cleanup leases.** Orphan/uncertain reconciliation does not use a separate lease collection. Reconciliation performs no destructive operation, and every write is conditioned on the exact state it inspected (`state: 'cleanup-pending'`), so concurrent invocations cannot produce incorrect states — at worst a dry-run count is duplicated. Provider deletion is entirely unimplemented, so there is no destructive operation to lease-fence. Rows older than the grace period with an active upload lease are never selected because heartbeat writes refresh `updatedAt`.
- **DELETE endpoint.** No document DELETE endpoint exists. Detachment is an audited non-destructive correction (`POST /api/documents/:id/detach`), and permanent removal awaits an owner-approved retention policy.

## Notifications

- **Job type vocabulary.** Implemented types are `operational-alert` and `manual-notification`; the sketch's `treatment-reminder` type was not invented because no verified treatment-reminder schedule existed. Categories are `high-severity`, `blood-test`, `manual`.
- **No separate `sending` status.** `claimed` plus `deliveryStartedAt` covers the in-flight window; a job recovered with `deliveryStartedAt` present becomes `uncertain` without re-invoking the provider.
- **No real-delivery environment flag.** The contract sketch allowed a real-delivery flag. The implementation is stricter: `getNotificationProvider()` unconditionally returns the simulator, so no environment variable combination can enable real delivery in this stage.
- **Scheduling mechanism.** Operational jobs are not enqueued inside the business-write transaction; they are created by deterministic upsert from a bounded scheduler scan, which the contract explicitly permits as the alternative when transactional enqueue is not practical. Logical identity uses the logical case and Asia/Kolkata day, so scan overlap and case transfer cannot duplicate a same-day reminder.
- **Recipient snapshot hash key.** The destination fingerprint is keyed with the session-signing secret (see docs/NOTIFICATIONS.md for the rotation consequence); a dedicated notification key is deferred to the real-provider design.

## Demo

- **Adapter shape.** The implemented demo does not extract a shared production/demo data-access interface because the production frontend remains server-rendered and the reserved visual overhaul belongs to a later stage. Instead the demo is a self-contained Vite application implementing the same workflow contracts against browser-local state. This trades the sketch's shared-component ideal for genuinely zero import-graph overlap with production server code, which is the stronger isolation property. The stable contracts for the future shared frontend are documented in the Stage 3 handoff.
- **Storage key.** The implemented namespace is `sheltercare.public-demo.v1` with an explicit `.corrupted` quarantine sibling.
