# Upgrading an existing installation

Nothing here runs automatically, and it was tested only on synthetic data. Rehearse on a copy of your database before touching the real one.

## What changes

- Records gain `version`, `caseId`, and, on transferred IPD records, `transferSourceId`. Each treatment entry gains an `entryId`. Missing `treatments` and `transferStatus` are filled in. Blank entries saved by the old app are kept as they are.
- Accounts gain `authVersion`. Stage 2 collections: `sessions`, `loginattempts`, `auditevents`. Stage 3 adds `documents`, `documentuploadrates`, `notificationjobs`, and `notificationrequests`; creating those empty collections/indexes does not migrate or rewrite any legacy document reference.
- Unique indexes allow one successor per source and one transfer per idempotency key.
- Everyone has to sign in again. New passwords need at least 12 characters; existing ones keep working.

The previous `migrate-dog-fields` scripts were removed: they could erase treatment history or reset a transfer status.

## Before you start

1. Choose a quiet window and stop the old app from being used.
2. Take a backup and check that it restores. Atlas free clusters have no automatic backups:
   ```bash
   mongodump --uri "$MONGODB_URI" --db <database> --out ./backup-before-upgrade
   ```
   The backup contains personal data. Keep it private and out of the repository.
3. Set a new random `JWT_SECRET` of at least 32 characters in the deployment.

## Steps

1. Dry run. It writes nothing and prints `changes` and `conflicts`:
   ```bash
   MONGODB_URI='<uri>' npm run migrate -- --db <database>
   ```
2. Resolve the conflicts below.
3. Apply:
   ```bash
   MONGODB_URI='<uri>' npm run migrate -- --db <database> --apply --confirm-db <database>
   ```
4. Run it again. `changes` should be empty. Review remaining `conflicts` and `timeDiagnostics`; conflicts are manual-review findings, not automatic normalization.
5. Deploy the new code.
6. Deal with administrator accounts (next section).

## Administrator accounts: do this before reopening the app

Existing accounts keep working after the upgrade, so check every one. The dry run lists each administrator as `review-administrator`.

- If you have no administrator you trust, run `npm run admin:create -- --db <database> --email <email> --name "<name>" --recover`.
- Revoke each account you do not recognise. There is no screen for non-paravet accounts yet; while signed in as an administrator, run in the browser console:
  ```js
  await fetch('/api/users/<id>/access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ disabled: true, reason: 'Unrecognised administrator' }) })
  ```
- Also review doctor and paravet accounts, and reset shared or seeded passwords (`doctor@example.com` from the old seed route, for example).

## Conflicts

| Kind | Meaning | What to do |
|---|---|---|
| `transfer-status-reset` | A transferred ABC record was marked not transferred | Re-run with `--apply ... --repair-transfer-status` |
| `duplicate-successors` | One ABC record has several IPD records | Decide by hand which is real; archive the others in the app. The unique source index is not built until this is resolved, so run the migration again |
| `possibly-erased-history` | A source has no treatments although its successor inherited some | Restore the source's `treatments` from a backup |
| `treatment-without-date` | A treatment entry has no date | It remains visible as an undated legacy entry and does not block new treatment, but review it by hand; do not invent a date |
| `treatment-invalid-date` | A treatment entry has an invalid or non-date value | Preserve the evidence and correct it by hand; do not invent a date |
| `duplicate-treatment-day` | More than one historical entry falls on the same Asia/Kolkata day | Review the entries; the migration never merges or deletes medical history |
| `unlinked-transfer` / `invalid-transfer-link` / `inconsistent-transfer-marker` | Transfer status, source id and link do not agree, or no successor can be found | Reconstruct the episode from a backup before relying on transfer linkage |
| `legacy-document-reference` | A photo, prescription image or report entry is malformed | Preserve the value and repair the reference by hand after checking storage |
| `legacy-public-cloudinary-document` | An entry is an older `res.cloudinary.com` URL | Inventory it, verify exact provider ownership, and migrate only after explicit approval and rehearsal |
| `unsupported-external-document-reference` | An entry is neither a registered ShelterCare document nor Cloudinary HTTPS | Preserve it and review manually; do not rewrite or delete it automatically |
| `ambiguous-document-ownership` | The same reference appears in more than one logical case | Resolve ownership manually before any migration; never merge medical records by content hash |
| `legacy-time-invalid-format` | A feeding, drip or surgery time is not a valid BSON Date | Convert it by hand only if the intended meaning is known |
| `wallclock-date-only-skipped` | A candidate time is exactly UTC midnight | It may be a date-only value, so the conversion leaves it unchanged |
| `missing-source` | An IPD record points to a source that does not exist | Check the backup |
| `invalid-severity`, `invalid-status` | A value outside the allowed list | Fix with an audited correction, or in the database for `status` |
| `unhashed-password` | A password stored in plain text | Reset it; that account cannot sign in until then |
| `wallclock-skipped` | A record changed after the time-conversion cut-off | Check its times by hand |

## Stage 3 document inventory

The migration report now includes `documentMigration` and `documentDiagnostics` for photos, prescription images/PDFs, blood-test reports and GPS photos. Entries are classified as registered documents, legacy public Cloudinary URLs, unsupported external references or malformed references, with ownership reported as single-record, copied-across-episodes or shared-across-cases. It also performs the inverse registry check: an available confirmed case-owned registry row that no episode references is reported as `registered-not-referenced`.

This is evidence only. The script does not contact Cloudinary, rewrite case references, merge duplicates, mark legacy objects private or delete anything. Older assets stay as they are until a separately approved provider migration is rehearsed on synthetic objects and then explicitly authorized. Registered `doc:` references are left untouched.

## Times entered before the upgrade (optional)

The old server read `datetime-local` values as its own local time. On a UTC host such as Vercel, a feeding, drip or surgery time typed as 10:00 was stored as 10:00 UTC and now displays as 15:30. BSON dates do not record how they were entered, so the migration cannot prove that interpretation from the database alone.

The report includes `timeFieldSummary` and `timeDiagnostics` for `lastFeedingTime`, `lastDripTime` and `surgeryTime`:

- `date-only-utc-midnight`: exactly 00:00:00.000 UTC. These may be date-only values and are never converted automatically.
- `ambiguous-instant-or-legacy-wallclock`: any other valid date-time. It may already be a correct UTC instant, or it may be the historical wall-clock representation. Conversion is only eligible after human evidence and an explicit cut-off.
- `invalid-format`: not a valid BSON Date. It is preserved and reported, never guessed.

`conversion` in each diagnostic is `eligible`, `not-requested`, `already-converted`, `skipped-date-only`, `skipped-after-cutoff` or `not-eligible`. Dry runs write nothing.

First compare one record you know with what the app shows. Only if it is 5 h 30 min late, run, with the current time as the cut-off and **before** anyone uses the new version:

```bash
MONGODB_URI='<uri>' npm run migrate -- --db <database> --apply --confirm-db <database> --convert-legacy-wallclock --legacy-before 2026-12-27T00:00:00Z
```

Replace the example time. Each converted record gets an audit event holding the old value, and is never converted twice. Values exactly at UTC midnight are reported but left unchanged because they may be date-only. Do not use this if the old app ran on a machine set to Indian time.

## Recovery

- **A step failed:** the script only fills missing fields, so it is safe to run again.
- **Wrong data afterwards:** restore into a new database, check it, then point `MONGODB_DB` at it:
  ```bash
  mongorestore --uri "$MONGODB_URI" --nsFrom '<database>.*' --nsTo '<database>_restored.*' ./backup-before-upgrade
  ```
- **Rolling back the code:** the old code ignores the added fields, but it has the security holes this upgrade closes. Prefer fixing forward. Do not run the old migration scripts.
