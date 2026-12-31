# Maintainability and overengineering review — Stage 4

The objective is a credible engineering project, not the maximum possible amount of
code. This review measures the codebase critically and records what was simplified,
what was deliberately kept, and why.

## Size metrics

| metric | original repo | Stage 4 final |
|---|---:|---:|
| production TS/TSX files | 75 | 139 |
| production source lines | ~8,000 | ~11,500 |
| test lines (all suites) | 0 | ~4,100 |
| benchmark harness lines | – | ~730 |
| demo source lines | – | ~1,280 |
| scripts (migration/verification) | – | ~690 |
| documentation lines | minimal | ~2,600+ |
| API routes | 18 | 39 |
| database collections | 1 (+auth) | 11 |
| runtime dependencies | – | 13 |
| dev dependencies | – | 13 |
| demo bundle (gzipped static build) | – | ~360 KB total dist |

Line counts are `wc -l` over the respective trees; production excludes tests,
benchmarks and the demo.

## What the growth bought

The ~3.5k added production lines since the original repository are not refactoring
churn: they are authentication, authorization, transactional case lifecycle, audit
history, the document subsystem, the notification engine and their input validation —
the functional scope of Stages 1–3. Stage 4 added **no new product modules**. The
Stage-4-specific additions are small and defensive:

- `models/ScanState.ts` (~40 lines) — one durable cursor document; replaces a
  starvation-prone scan design. Justified by a confirmed correctness defect.
- The fan-out/scan visitor restructuring is a rewrite of existing code, not new surface.
- `NOTIFY_FINGERPRINT_SECRET` handling (~30 lines) — decouples secret rotation domains.

## Dead code and simplifications performed

- **`components/ExampleUsage.tsx` deleted**: an original-repo loading-pattern showcase
  referenced by nothing. Also removes a lint-warning source.
- **Dead indexes removed** (measured or construction-proven): multikey
  `treatments.date` (never queried, maximum write amplification), redundant
  `status`, superseded `status+archivedAt+updatedAt`, measured-zero-access
  `status+admissionDate`, construction-dead audit `operation`-leading index. Fewer
  indexes is less write amplification *and* less schema surface to reason about.
- **The notification fan-out is simpler after fixing**: one per-page streaming loop
  replaces the build-everything-then-chunk structure.

## Deliberately kept complexity (protections, not overengineering)

- **The document upload state machine** (cleanup-pending / available / detached /
  failed × provider-state uncertainty) is large because ambiguous provider outcomes
  are irreducibly complex; each transition is regression-tested. Removing it would
  remove reliability protections, which the brief forbids.
- **Lease fencing with heartbeats** on uploads and job claims: the cost of correctness
  under serverless retries. Kept.
- **Snapshot transactions with version guards** on all case mutations: the write
  conflict serialization they provide is exactly what the capacity-race regression
  test depends on.
- **Dual-redaction audit sanitization** (write-time and read-time): defence in depth
  for medical-adjacent personal data. Kept.

## Duplication and abstraction assessment

- No duplicated implementations of domain rules were found: field-permission rules
  live in exactly one client-safe module shared by server and forms; severity/treatment
  utilities are single-sourced and shared with the demo.
- Abstraction layers are shallow: routes → service functions → models. There is no
  repository pattern, no dependency-injection container, no event bus — appropriate
  for this size.
- The 13 runtime dependencies each carry their weight (auth: bcryptjs, jsonwebtoken;
  validation: zod; database: mongoose; provider: cloudinary; framework: next/react).
  No dependency was added in Stage 4.

## Configuration assessment

Environment variables are 6 + 2 optional (`APP_ORIGIN`, `NOTIFY_FINGERPRINT_SECRET`),
each documented with exact semantics in the handoff. No unnecessary configuration
surface was added; the notification secret is optional and backwards-compatible.

## Test-fixture maintainability

Test fixtures centralize case creation (`tests/fixtures.ts`), file bytes
(`tests/fileFixtures.ts`) and user/session helpers (`tests/helpers.ts`); database
tests use one shared replica-set harness. The benchmark dataset generator is
deterministic and self-contained. No fixture requires external services.

## Residual lint debt

32 → 31 warnings (0 errors throughout): the ExampleUsage removal eliminated one, and
the visibility-aware badge polling introduced two `exhaustive-deps` warnings that were
then resolved properly with a stable `useCallback` — no suppressions anywhere. All
remaining warnings are in frontend components scheduled for the Opus redesign; the
handoff documents each with its correct resolution.
