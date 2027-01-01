# Persistent notification jobs

Stage 3 replaces direct operational sends with MongoDB-backed jobs and a deterministic simulated provider. No real WhatsApp, Twilio or Meta delivery is enabled or claimed.

## Job model

`models/NotificationJob.ts` stores:

- unique `jobKey` and unique `idempotencyKey` for logical identity and provider deduplication;
- type (`operational-alert` or `manual-notification`) and category (`high-severity`, `blood-test`, `manual`);
- case/record references when applicable;
- scheduled and next-attempt instants in UTC;
- exactly one server-resolved recipient snapshot containing user id/name and a keyed destination hash, not the destination itself;
- minimized operational payload and payload hash;
- status, attempts, maximum attempts, lease owner/id/expiry, sanitized error class, provider reference, and bounded attempt history;
- cancellation metadata.

Job uniqueness is a database guarantee for job creation. It is **not** exactly-once external messaging. A provider may accept a message while its response is lost; such outcomes become visible `uncertain` jobs rather than being blindly retried.

## Scheduling

Operational reminders are deliberately limited to the verified pre-Stage-3 cron categories. The day-six ABC transfer prompt is a browser workflow cue, not a pre-existing notification schedule, and daily treatment entries are clinical records rather than a verified reminder policy:

- active high-severity cases;
- active cases whose blood test is required and due under the existing three-day rule.

The day-six ABC rule was verified as an in-application transfer prompt, not as a pre-existing external notification, so Stage 3 does not invent a day-six messaging reminder.

Archived records and ABC source episodes already transferred to IPD are skipped during scanning. Job identity uses the logical case rather than one physical episode, so an ABC→IPD transfer cannot create a second same-day reminder for the same animal. Eligibility is evaluated again immediately before delivery against the current active episode of that logical case; released, archived, resolved, or otherwise ineligible cases cause cancellation rather than delivery.

The deterministic operational identity is:

`operational:<category>:<logical caseId>:<Asia/Kolkata day>:<recipientUserId>`

Asia/Kolkata is used only for the operational calendar day. Stored execution instants are UTC. Overlapping scheduler invocations upsert the same key, and database uniqueness allows only one row.

The operational scan is bounded (500 candidates by default, hard-capped at 1000). This is appropriate for the current shelter scale but is not a complete large-scale scanning design; Stage 4 should reassess indexing/cursor partitioning if active-case volume grows beyond that bound.

## Recipients

Recipients are enabled administrator-doctors resolved server-side. An individual `notificationDestination` is preferred; otherwise the owner-configured shared `NOTIFY_TO` contact is used. `notificationsEnabled: false` and account revocation are respected at scheduling and again at execution time.

Recipient resolution is deterministic and bounded to 20 administrator-doctor recipients by default (hard-capped at 100). The keyed destination fingerprint currently uses the session-signing secret so that the contact value is not copied into the job collection. Rotating that secret therefore makes already queued recipient snapshots fail closed as `recipient-ineligible`; cancel or requeue them only after the rotation is complete. A future real-provider design should use a dedicated notification key rather than the session secret. Client notification requests cannot supply a telephone number or arbitrary recipient. Administrator doctors can configure another staff recipient through `POST /api/users/:id/notification` with `enabled`, an optional validated destination or `null`, and a mandatory reason. The destination itself is never returned or written to audit history; audits record only whether one is configured. Management responses omit destinations, destination hashes, payloads and lease internals. Real delivery remains absent, so no real recipient is contacted.

## Claiming and lease semantics

`runNotificationWorker` is bounded for serverless execution:

- maximum 20 jobs by default and no more than 50 per invocation;
- atomic `findOneAndUpdate` claiming of due pending/retryable jobs or expired claims;
- unique lease id and owner, with lease expiry;
- stale workers must still match status, lease id and unexpired lease before incrementing attempts or writing outcomes;
- lease heartbeat extends long provider calls while the worker remains alive;
- each provider call is wrapped in a bounded delivery timeout (8 seconds by default, also capped below the lease); timeout is ambiguous rather than successful;
- crashed workers stop heartbeating and their jobs become recoverable after expiry; a job marked as having started provider delivery is recovered as `uncertain` rather than being invoked blindly again;
- worker wall-clock work is budgeted; the worker claims the next job only inside that budget, so jobs it cannot inspect remain claimable by a later invocation rather than being stranded under an unused lease.

The lease reduces concurrent duplicate provider invocations. It cannot prove exactly-once delivery if a worker fails after provider acceptance but before recording the result; that uncertainty is represented explicitly.

## Delivery outcomes and retry policy

The only provider adapter in Stage 3 is deterministic and local. It supports success, definite retryable failure, definite permanent failure, ambiguous/timeout outcomes, delayed success and duplicate invocation scenarios without network I/O.

Outcome handling:

- success → `simulated` (not `sent`, because no real delivery occurred);
- retryable failure → bounded exponential backoff with deterministic jitter;
- retry exhaustion → `failed`;
- permanent failure → `failed` without further automatic retry;
- ambiguous outcome/adapter exception or interrupted in-flight delivery → `uncertain`, requiring operator judgement;
- ineligible case/recipient at execution time → `cancelled`.

Default policy: five attempts, starting at 30 seconds, exponential to a 15-minute cap plus deterministic jitter. Backoff values are implementation constants, not delivery-time guarantees.

## Management API

All management routes require the administrator-only `notification:manage` permission:

- `GET /api/notifications/jobs` — paginated operational metadata, maximum 50 items per page;
- `GET /api/notifications/jobs/:id` — status and bounded recent attempt history;
- `POST /api/notifications/jobs/:id/cancel` — reasoned cancellation of pending/retryable/uncertain jobs;
- `POST /api/notifications/jobs/:id/requeue` — reasoned requeue of eligible failed/uncertain jobs without resetting attempts; jobs that already reached `maxAttempts` are not eligible because operators cannot reset attempt limits through this API.

Cancellation and requeue use atomic status filters inside transactions and write audit events. Claimed jobs are not cancelled underneath a worker. Ordinary users cannot execute provider calls, edit attempts or directly mutate job state.

`POST /api/notify` queues manual administrator notifications with an `Idempotency-Key`. It accepts only a message, provider `simulated`, and—outside production—an explicit simulation scenario. It returns `202`; it never synchronously sends. A durable canonical fan-out intent is stored in `notificationrequests` before recipient jobs are upserted, so an interrupted equivalent retry can complete missing rows. Repeating an equivalent request returns the existing jobs. The canonical request includes the recipient fan-out: if the enabled recipient set changes before a retry, or if the message/scenario differs, the same key returns `409 IDEMPOTENCY_KEY_REUSED` rather than silently producing different notifications.

## Scheduler contract and hosting limitation

Cron/worker routes fail closed when `CRON_SECRET` is missing, shorter than 16 characters, or an obvious low-entropy placeholder. Both forms are accepted using timing-safe comparison:

- `Authorization: Bearer <CRON_SECRET>` (what Vercel Cron sends);
- `x-cron-secret: <CRON_SECRET>` (useful for a controlled local/non-Vercel scheduler).

Vercel Cron sends HTTP GET requests to production deployments. Therefore:

- `GET/POST /api/notify/run` schedules due operational jobs and then runs a bounded worker batch;
- `GET/POST /api/notifications/worker` runs only the bounded worker batch.

Vercel now describes Cron Jobs as a legacy feature migrating to Schedules. The same bearer-secret path contract remains available for path schedules when `requestMethod` is `GET`; private function/queue targets are a future deployment hardening option but were not live-verified in Stage 3. `vercel.json` configures one free-tier-compatible daily invocation of `/api/notify/run` at `0 2 * * *` UTC. That is the 07:30-08:30 Asia/Kolkata invocation window on Hobby because Hobby has only hourly precision. On the current Hobby tier, a cron expression can run at most once per day and only within the scheduled UTC hour. This system therefore cannot promise minute-level or exact-time reminder delivery on free hosting. Retry backoff is persisted correctly, but a retry that becomes due after the daily invocation normally waits for the next invocation unless an operator also runs the authenticated worker endpoint from a controlled scheduler. The design is suitable for daily operational reminders, not urgent time-critical escalation. Vercel Schedules, Pro/minute-level cron, or another controlled minute-level scheduler would be required for tighter timing; no paid scheduler is mandatory for correctness, only for timeliness.

## Real-provider boundary

There is no approved real provider adapter in Stage 3. `getNotificationProvider()` always returns the simulator. `NOTIFICATIONS_ENABLED`, Twilio and Meta variables do not cause this job engine to perform real delivery. Any future real adapter must implement provider idempotency/deduplication, bounded timeouts, failure classification, uncertain-submission reconciliation, and live-provider verification before being enabled.
