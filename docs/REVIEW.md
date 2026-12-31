# Independent security and correctness review — Stage 4

A fresh review of the entire integrated implementation was conducted in a separate,
read-only review context (not the session that wrote the code). Findings are classified
by severity; confirmed defects were fixed at root cause with regression tests against a
real replica set. The reviewer's verified-sound areas are summarized at the end.

## Confirmed defects and remediation

### D1 — fan-out bulk-write failures could be silently swallowed — MEDIUM (fixed)

**Finding.** Two compounding bugs in the scheduler's bulk-upsert error handling:
a non-bulk failure (network selection, timeout) produced no `writeErrors`, so the
"only duplicates are benign" filter passed vacuously and the error was swallowed as if
every row were a duplicate; and the successful-upsert accounting probed properties the
driver does not expose, so partial successes were miscounted.

**Root cause.** Empirically confirmed during remediation: when the server fails the
whole command, the driver throws `MongoBulkWriteError` with an **empty** write-error
list — indistinguishable from "nothing failed" under the old logic.

**Fix.** `fanoutAlertPage` in `lib/services/notificationJobs.ts` now tolerates only
failures *fully explained* by duplicate-key write errors: an empty error list, a
missing error list, or any non-11000 code rethrows. Structural typing replaces
`instanceof` so duplicated driver copies cannot fool the check.

**Regression tests.** `tests/database/notifications.test.ts` — "propagates
infrastructure failures…": a failCommand fault injection on the update command and a
mocked non-bulk error both surface as errors, no scan cursor is committed, and the
retried pass covers the whole population.

### D2 — scan cursor committed before fan-out — LOW/MEDIUM (fixed)

**Finding.** The durable scan cursor advanced regardless of whether the fan-out for
those rows succeeded; combined with D1, a mid-pass infrastructure failure could strand
a slice of the active population's reminders for up to a day.

**Fix.** The scan now accepts a visitor that runs per page *before* the cursor can
advance past it; scheduling fans out inside the visitor. A fan-out failure aborts the
scan with the cursor still behind the unscheduled rows, so the next invocation re-scans
and retries the same deterministic, idempotent upserts. Verified by the same regression
test as D1.

### D3 — legacy records without `status` inconsistent across operational views — LOW/MEDIUM (fixed)

**Finding.** Write paths treat a missing `status` as an open case (`OPEN_CASE`), but the
reminder scan, the pending-treatments badge, the dashboard counts and the worker's
execution-time eligibility check required literal `'active'`. The migration deliberately
does not invent lifecycle state, so pre-migration records genuinely keep a missing
status: they were writable but invisible to reminders and statistics, and their queued
jobs were cancelled as ineligible.

**Fix.** All operational reads align with `OPEN_CASE` semantics (`status` in
`['active', null]`). User-facing explicit status filters remain literal, because they
select records by stored value rather than operational concept.

**Regression tests.** Database: legacy record without status is scanned, scheduled and
executed rather than cancelled. Integration: a legacy record appears in the dashboard
counts and the pending-treatments badge.

### D4 — detachment from an archived case left a dangling reference — LOW (fixed)

**Finding.** The detachment `$pull` scope excluded archived records, so detaching a
document whose case was archived flipped the registry to `detached` while the frozen
record kept a `doc:` reference forever — content permanently unavailable, reference
permanently present.

**Fix.** The pull scope now includes archived records. Detaching is already an audited,
reasoned, doctor-only correction, and removing a dead reference from a frozen record is
the consistent completion of that correction. Regression test: archive → detach → the
reference is gone from the archived record.

### D5 — unbounded fan-out memory — LOW, theoretical at this scale (fixed)

**Finding.** The fan-out built every alert×recipient operation in memory before writing
anything — bounded only by the population.

**Fix.** Per-page fan-out (the D2 redesign) bounds memory at page size regardless of
population. Implemented as a consequence of the D2 fix; no separate test because the
behavioral surface is identical.

### D6 — login rate limiting trusts forwarded client addresses — LOW (documented)

**Finding.** `x-real-ip`/`x-forwarded-for` are trusted for rate-limit bucketing; a
deployment that does not overwrite them lets a client rotate buckets. Impact is bounded
because the per-account email bucket binds regardless of IP. Accepted as a documented
deployment caveat (Vercel overwrites these headers); no code change.

## Areas verified sound by the independent reviewer

- **Authentication/sessions**: server-side revocation, authVersion invalidation on
  role/disable/reset, bcrypt dummy-compare against user enumeration, atomic
  rate-limit counters, timing-safe secret comparison, weak-secret rejection, strict
  same-origin CSRF on every mutation including login/logout.
- **Authorization**: all 39 API routes enumerated and wrapped with plausible
  permissions; no IDOR found; audit redaction applied at write and again at read;
  case-audit access scoped to the record's own case.
- **Transactional integrity**: admission idempotency records in-transaction with
  post-error reconciliation; transfer uniqueness enforced by the database;
  version-guarded writes; audit events in the same transaction; reopen fails closed.
- **Documents**: real byte-structure validation (not magic bytes), no existence oracle
  for non-doctors, case-association smuggling refused, legacy detach refuses registered
  references, lease fencing, atomic rate limiting.
- **Notifications**: server-resolved recipients re-validated at execution time,
  state-guarded cancel/requeue, simulated outcome refused in production.
- **Demo isolation**: no production imports; the isolation scan covers secrets,
  provider hosts, API paths and the session cookie name.
- **Injection/ReDoS**: search input is regex-escaped; sort fields whitelisted;
  pagination bounded.

## Additional Stage 4 review work (authoring session)

Beyond the independent pass, the following brief-required reviews were performed:

- **Document-management racing**: verified that concurrent uploads racing the last
  category slot cannot exceed caps — capacity is re-proven inside the snapshot
  transaction and the version-guarded write serializes contenders (regression test:
  four uploads race one remaining slot, exactly one succeeds, count never exceeds the
  cap). Upload completion racing closure/archival is rejected by the `OPEN_CASE` guard
  inside the same transaction; detachment racing finalization is fenced by registry
  version and state checks; stale-uploader ownership is lease-fenced with heartbeat
  evidence (pre-existing tests).
- **Audit-history storage**: reads are index-covered and paginated; the dead
  operation-leading index was removed (write amplification on the hottest write path).
  Retention recommendation below.
- **Migration scripts**: repeatability verified (idempotent fills, report-first
  diagnostics); the opt-in obsolete-index drop is explicit and limited to exact names.

## Audit retention recommendation (not implemented — no destructive policy approved)

Audit events are medical-record lineage: they must not be deleted or TTL-expired.
Growth is bounded in practice — events are small (redacted, truncated arrays), and
even the 25k-episode synthetic dataset's ~112k events are a few hundred MB at most.
Recommendation for the owner, in order of preference:

1. **Do nothing for now.** At realistic shelter volume the collection is small; the
   indexes keep reads fast regardless of total size because queries are scoped.
2. **Cold archival when size actually hurts**: export events older than an approved
   horizon (e.g. 7 years) to immutable offline storage (Atlas export → object storage),
   then — only after verifying the export — remove them in a rehearsed maintenance
   window. This is a destructive operation requiring explicit owner approval, a backup,
   and legal review; it is documented here as a future procedure, not implemented.
3. Never implement TTL indexes or automatic expiry on audit events.
