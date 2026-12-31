# Secure document management

Stage 3 replaces public Cloudinary links for new uploads with a registry-backed private document flow. It does **not** claim that historical public objects have already become private.

## Trust boundary

The browser never receives a Cloudinary credential, provider secret, or an unrestricted storage identifier. New case records store opaque references of the form `doc:<32 lowercase hex characters>`. The authoritative mapping is in the MongoDB `documents` collection.

Cloudinary and MongoDB cannot commit in one distributed transaction. The implementation therefore records durable registry states before and after provider contact and treats provider completion and database attachment as separate, recoverable facts.

## Registry model

`models/DocumentRegistry.ts` stores:

- `documentId`: public opaque identifier used in `doc:` references;
- `uploadKey` and `requestHash`: actor-scoped idempotency identity and canonical upload hash;
- optional logical `caseId`, initial physical `recordId`, transferred `episodeIds`, and `field` for the intended or actual association;
- `kind`, validated `mimeType`, extension, byte count, SHA-256 and sanitized display filename;
- Cloudinary `providerPublicId`, optional provider asset id, resource type and `authenticated` delivery type;
- uploader identity, upload/attachment/detachment timestamps and detachment reason;
- lifecycle `state`, provider confirmation state, failure class and version;
- short-lived upload lease fields used only while provider contact is in progress.

Important indexes are initialized before transactional writes: unique `documentId`, unique `uploadKey`, a partial unique provider/public-id/resource-type index, lookup indexes for case/record/state/hash, plus expiry indexes for upload-rate rows. `lib/services/transaction.ts` initializes document, notification, session and rate-limit indexes together.

### States

Document lifecycle states are deliberately small:

- `pending-upload`: durable intent created; provider not yet contacted;
- `cleanup-pending`: provider outcome or final database attachment is uncertain/recoverable;
- `available`: provider write is confirmed and the document may be attached or is attached;
- `detached`: audited correction; metadata is retained, ordinary content access is denied;
- `failed`: definite provider rejection or confirmed provider absence after reconciliation.

Provider state is independent: `not-contacted`, `uncertain`, or `confirmed`. `confirmed` means the application recorded enough evidence that the bytes must never be uploaded again under that identity.

## Upload validation

`lib/documents/validation.ts` validates actual bytes, not the browser MIME type:

- exactly one file per multipart request;
- maximum 3 MB per file;
- JPEG, PNG, GIF, WebP and basic PDF containers only;
- image dimension and total-pixel limits;
- PDF structural markers plus rejection of common active-content constructs;
- filename sanitization and filename-extension/content consistency.

This is content-structure validation, not malware scanning. It does not claim complete PDF parsing, decompression-bomb detection or antivirus capability. Vercel additionally rejects ordinary function request bodies above its platform limit (4.5 MB by default at the time of verification), which is close to the application limit; the application checks remain necessary because platform limits are not authorization or content validation. The current Next.js multipart API buffers the accepted bounded file in memory, so a future large-file design would need a streaming or direct-upload architecture instead of simply raising the limit.

## Upload lifecycle

1. Authentication, role permission, document category, target case state, case/document count and actor upload-rate checks run before provider contact.
2. A durable intent is created with key `<actor>:<Idempotency-Key>` and a hash of bytes/category/target metadata.
3. Reusing the same key with different bytes conflicts. Repeating the equivalent request can replay the stored result.
4. A short database lease fences concurrent provider contact for the same upload key. The lease is heartbeated during slow provider calls and provider inspection/upload calls are bounded by a 60-second timeout (test hooks can lower it). Simultaneous retries receive `409 UPLOAD_IN_PROGRESS` rather than both uploading.
5. New uploads use an application-generated deterministic Cloudinary public id and `authenticated` delivery.
6. A retry after an uncertain response first inspects that deterministic provider identity. If the object exists, bytes are not uploaded again. Only a proven-missing object is uploaded again.
7. Provider confirmation is persisted before case attachment. A lease-fenced write prevents a stale uploader from overwriting a newer attempt.
8. Registry finalization and case-reference attachment commit in one MongoDB transaction with document and case audit events.
9. Provider calls remain outside MongoDB transactions.

Definite provider rejections become `failed` and are not retried under the same intent. Ambiguous network, timeout, inspection or 5xx outcomes remain conservative `cleanup-pending`/`uncertain` cases rather than being assumed successful.

## Case association rules

Case writes may add registered document references but cannot remove them through ordinary case updates. Removal returns `DOCUMENT_DETACH_REQUIRED` and must use the audited detachment endpoint.

Association validates:

- document existence, availability and provider confirmation;
- record/logical-case consistency;
- category consistency;
- open, unarchived, non-terminal target state;
- at most 50 documents per case and per-category maxima (20 photos, 20 prescription images, 10 prescription PDFs, 10 blood-test reports, one GPS pickup/drop photo);
- clinical categories (`prescriptionPdfs`, `bloodTest.reports`) are doctor/administrator-only;
- a still-unattached upload can be associated only by its uploader or by a doctor/administrator doctor, so one paravet cannot claim another uploader's pending document.

Transferred ABC/IPD episodes share the logical case. Transfer adds the successor physical record to each registered document's `episodeIds` inside the transfer transaction. Detachment removes the reference from every episode in that logical case in one transaction.

## Private delivery

Cloudinary objects are uploaded with delivery type `authenticated`. `GET /api/documents/:documentId/content` authorizes the user first and then redirects to a Cloudinary `private_download_url` with an approximately 60-second expiry. Responses use `Cache-Control: no-store`.

Authorization behavior:

- anonymous access is denied;
- case-linked documents require staff document-read permission;
- detached documents are denied through ordinary content access;
- an unattached upload can be previewed only by its uploader or a doctor;
- another paravet receives the same not-found behavior as for a nonexistent document;
- direct document ids do not bypass these checks.

Cloudinary documentation states that `private_download_url` creates a time-limited signed URL for private/authenticated assets. These URLs are not cached on the CDN and are delivered through an authenticated Cloudinary API path; Cloudinary cautions that this delivery method costs more bandwidth than CDN delivery, which is a Stage 4 scale/cost consideration rather than a reason to expose originals. This capability was verified from documentation, not against a live credentialed Cloudinary account in Stage 3.

Residual risk: anyone who possesses an already issued URL can use it until its short expiry. The application does not log issued URLs, but browser history, proxies, screenshots or user sharing can still expose them within that window. Existing legacy public objects do not expire and remain a separate migration prerequisite.

PDFs are stored as `raw` assets so bytes are preserved exactly; their public IDs therefore retain `.pdf` while the signed download request also supplies the documented `format=pdf` parameter. This follows the SDK/documentation interpretation used here, but it has not been live-verified without Cloudinary credentials. The first credentialed staging deployment must upload one image and one PDF and verify both private downloads before enabling production traffic. Cloudinary Free product environments may also block ordinary PDF/raw CDN delivery by default. The signed `api.cloudinary.com` download endpoint is expected to be separate from CDN delivery, but that behavior is part of the same first-live verification; do not loosen global Cloudinary delivery settings unless live evidence shows they apply and the owner approves the exposure model.

## Detachment and retention boundary

Doctors and administrator-doctors may detach a document only with:

- exact confirmation `DETACH`;
- a mandatory reason;
- the current document version;
- actor attribution and audit history.

Paravets cannot detach clinical documents. Detachment preserves registry metadata and never deletes the provider object. Archived case snapshots remain immutable: detachment updates unarchived episode associations, while an archived snapshot can retain the historical reference as evidence. Even then the registered document is globally detached and ordinary content access is denied. Legacy public references in archived records cannot be corrected through the legacy endpoint without violating the archive invariant; they remain a manual administrative review item.

Permanent deletion is deliberately not implemented. There is no approved retention policy or owner authorization for destructive deletion of medical records. Even cleanup of confirmed unassociated temporary uploads is currently report-only; no automatic Cloudinary deletion occurs.

Legacy public references have a separate exact-match endpoint, `POST /api/dogs/:id/documents/detach-legacy`. It removes only the exact legacy reference from the logical case and audits the correction. It does not rewrite URLs, infer provider identity, or delete provider objects.

## Reconciliation

`POST /api/documents/reconcile` is cron-secret protected. By default it is a bounded dry run; `?apply=true` applies conservative registry-state reconciliation. `GET` is always a dry run because Vercel scheduler invocations are GET requests.

Reconciliation is bounded to at most 100 rows per invocation. It:

- inspects old uncertain `cleanup-pending` uploads and reports `wouldFail`/`wouldFinalize` outcomes in dry-run before any write;
- marks confirmed-missing uploads failed without provider deletion;
- finalizes existing provider objects only for uploads that were never intended for attachment;
- leaves intended attachments for retry/operator review because the original actor/version context is absent;
- reports old unattached available uploads as orphan candidates without deleting them;
- never deletes historical attached medical documents.

## Legacy diagnostics

The migration tool classifies existing references without changing them:

- `registered-document`;
- `legacy-public-cloudinary`;
- `unsupported-external-reference`;
- `malformed-reference`;
- ownership copied across episodes or shared across logical cases.

The report is a dry-run inventory. Public Cloudinary assets remain public until a separately approved, rehearsed provider migration changes their delivery type or replaces references. No real provider migration was performed in Stage 3.
