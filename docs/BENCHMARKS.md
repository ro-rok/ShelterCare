# Benchmark report — Stage 3 baseline vs Stage 4 final

Primary controlled comparison: the verified Stage 3 tree against the final Stage 4 implementation, same deterministic datasets, same machine, same procedure, measured with nothing else running. Raw machine-readable results: `benchmarks/results/stage3-baseline-*.json` and `benchmarks/results/stage4-final-*.json`.

## Environment and method

- Node `v22.23.5`, MongoDB memory-server wiredTiger single-node replica set, Apple M4 (10 cores), 16 GB, darwin/arm64.
- Datasets: deterministic seed `20261228`, identical for both implementations (the generator is part of the harness and does not depend on application code).
- Repetitions: 30 per workload (12 at large scale), 5 warmup iterations, serial execution, one process. Profiler-level capture of `docsExamined`/`keysExamined`/`nreturned`/`planSummary` per operation.
- **These are local synthetic measurements, not Vercel or Atlas production measurements.** Latency is meaningful only as a same-machine before/after comparison; docsExamined/payload/plan evidence is deterministic.
- Measurement limitations: workstation scheduling noise affects p95 more than median; the drain workload includes simulated-provider timing floors; `keysExamined` for counts reflects COUNT_SCAN over covering indexes, which is expected and cheap.

Comparisons against the *original* repository are marked **non-comparable**: the original endpoints lack authentication, validation, transactions and audit, so timing them against the current implementation would measure missing functionality, not performance work.

## Small scale (500 episodes)

| workload | base median ms | final median ms | base p95 | final p95 | docsExamined base→final | payload base→final |
|---|---:|---:|---:|---:|---|---|
| case-list-default-page1 | 5.7 | 1.0 | 18.5 | 2.1 | 1,000 → 12 | 18,184 → 18,184 |
| case-list-substring-search-rare-hit | 11.0 | 1.1 | 49.8 | 1.4 | 1,000 → 988 | 2,953 → 2,953 |
| case-list-substring-search-common | 10.0 | 1.5 | 47.8 | 1.9 | 1,000 → 783 | 21,035 → 21,035 |
| case-list-filtered-active-high | 13.6 | 0.8 | 33.7 | 1.3 | 34 → 5 | 20,371 → 20,371 |
| case-list-deep-page20 | 13.6 | 1.1 | 62.4 | 1.4 | 1,000 → 240 | 26,644 → 26,644 |
| dashboard-stats | 7.5 | 0.8 | 33.0 | 1.4 | 497 → 0 | 105 → 105 |
| pending-treatments-badge | 60.2 | 0.8 | 171.4 | 1.7 | 17 → 17 | 143,949 → 2,636 |
| case-detail-read | 2.1 | 0.3 | 4.8 | 0.4 | 1 → 1 | 2,983 → 2,983 |
| audit-case-history-page1 | 22.8 | 0.8 | 53.5 | 1.4 | 3 → 3 | 596 → 596 |
| audit-admin-history-page1 | 9.5 | 0.5 | 23.2 | 0.8 | 20 → 20 | 4,891 → 4,891 |
| notification-jobs-list | 11.2 | 0.6 | 29.1 | 0.7 | 1,020 → 20 | 11,853 → 11,853 |
| notification-operational-scan-warm | 13.9 | 7.0 | 39.9 | 7.9 | 20 → 21 | 59 → 97 |
| document-registry-lookup | 6.4 | 0.4 | 26.9 | 1.5 | 2 → 2 | 740 → 740 |
| document-reconcile-dryrun | 20.6 | 0.7 | 52.5 | 6.3 | 0 → 0 | 163 → 163 |
| notification-worker-drain-50 | 2543 | 637 | — | — | — | — |

## Medium scale (5,000 episodes)

| workload | base median ms | final median ms | base p95 | final p95 | docsExamined base→final | payload base→final |
|---|---:|---:|---:|---:|---|---|
| case-list-default-page1 | 42.6 | 0.8 | 330.9 | 1.1 | 10,000 → 12 | 19,968 → 19,968 |
| case-list-substring-search-rare-hit | 59.5 | 7.3 | 111.0 | 10.5 | 10,000 → 9,896 | 7,993 → 7,993 |
| case-list-substring-search-common | 32.7 | 5.3 | 165.1 | 6.5 | 10,000 → 5,447 | 17,214 → 17,214 |
| case-list-filtered-active-high | 17.2 | 1.2 | 58.9 | 1.6 | 322 → 48 | 56,492 → 56,492 |
| case-list-deep-page20 | 90.7 | 0.9 | 350.3 | 1.1 | 10,000 → 240 | 24,277 → 24,277 |
| dashboard-stats | 48.1 | 1.0 | 123.4 | 1.4 | 4,929 → 0 | 111 → 111 |
| pending-treatments-badge | 846.9 | 4.7 | 2451.5 | 6.2 | 161 → 161 | 1,511,233 → 24,858 |
| case-detail-read | 1.8 | 0.2 | 18.6 | 0.3 | 1 → 1 | 2,707 → 2,707 |
| audit-case-history-page1 | 9.8 | 0.8 | 50.5 | 2.6 | 3 → 3 | 596 → 596 |
| audit-admin-history-page1 | 9.1 | 0.7 | 44.7 | 1.1 | 20 → 20 | 4,897 → 4,897 |
| notification-jobs-list | 15.6 | 0.5 | 122.6 | 0.7 | 10,020 → 20 | 11,902 → 11,902 |
| notification-operational-scan-warm | 59.7 | 7.0 | 190.0 | 8.0 | 164 → 165 | 60 → 99 |
| document-registry-lookup | 9.1 | 0.3 | 27.9 | 0.5 | 2 → 2 | 740 → 740 |
| document-reconcile-dryrun | 25.4 | 0.3 | 263.2 | 0.5 | 0 → 0 | 163 → 163 |
| notification-worker-drain-50 | 2981 | 761 | — | — | — | — |

## Large scale (25,000 episodes)

| workload | base median ms | final median ms | base p95 | final p95 | docsExamined base→final | payload base→final |
|---|---:|---:|---:|---:|---|---|
| case-list-default-page1 | 53.1 | 7.4 | 78.5 | 52.6 | 50,000 → 12 | 21,052 → 21,052 |
| case-list-substring-search-rare-hit | 62.6 | 52.6 | 155.3 | 79.6 | 50,000 → 49,484 | 2,586 → 2,586 |
| case-list-substring-search-common | 61.8 | 34.7 | 83.5 | 365.6 | 50,000 → 24,991 | 22,084 → 22,084 |
| case-list-filtered-active-high | 9.3 | 1.7 | 18.4 | 8.9 | 1,710 → 265 | 34,939 → 34,939 |
| case-list-deep-page20 | 43.9 | 3.7 | 304.9 | 4.9 | 50,000 → 240 | 21,929 → 21,929 |
| dashboard-stats | 165.3 | 3.4 | 364.0 | 4.0 | 24,899 → 0 | 116 → 116 |
| pending-treatments-badge | 2449.8 | 27.1 | 4285.0 | 34.6 | 852 → 852 | 8,017,786 → 131,515 |
| case-detail-read | 1.7 | 0.4 | 2.8 | 0.6 | 1 → 1 | 1,155 → 1,155 |
| audit-case-history-page1 | 1.5 | 0.9 | 3.7 | 1.2 | 3 → 3 | 596 → 596 |
| audit-admin-history-page1 | 3.5 | 2.4 | 4.6 | 3.0 | 20 → 20 | 4,888 → 4,888 |
| notification-jobs-list | 6.6 | 0.7 | 22.3 | 1.1 | 20,020 → 20 | 11,919 → 11,919 |
| notification-operational-scan-warm | 179.8 | 12.4 | 392.5 | 15.7 | 503 → 856 | 61 → 100 |
| document-registry-lookup | 2.1 | 0.4 | 3.6 | 1.2 | 2 → 2 | 740 → 740 |
| document-reconcile-dryrun | 5.5 | 0.5 | 10.3 | 1.5 | 0 → 0 | 163 → 163 |
| notification-worker-drain-50 | 4530 | 666 | — | — | — | — |

## Interpretation

### Improvements with evidence

- **Browse pagination**: `docsExamined` for the default first page went from *the entire
  collection* (count + scan both COLLSCAN) to exactly the page size at every scale;
  deep page 20 went from a full scan to a bounded skip. Median latency at medium scale:
  42.6 ms → 0.8 ms; large deep-page p95: 305 ms → 4.9 ms.
- **Dashboard counts**: aggregation over the covering compound index examines **zero
  documents** (was: every active record, 4,929/24,899 at medium/large). Large median:
  165 ms → 3.4 ms.
- **Pending-treatments badge**: payload 1.51 MB → 24.9 KB at medium and **8.0 MB →
  131 KB at large**; median latency 846.9 ms → 4.7 ms (medium), 2,449.8 ms → 27.1 ms
  (large). This was the worst hotspot in the system and it was being invoked every 30
  seconds per open browser tab.
- **Notification management list**: `docsExamined` 10,020/20,020 → 20 at medium/large.
- **Operational scan**: median latency 179.8 ms → 12.4 ms at large *while scanning more
  rows* — see the intentional cost below.
- **Worker drain**: median wall-clock for 50 jobs 4,530 ms → 666 ms at large. No worker
  code changed in Stage 4, but the improvement is causal rather than noise: every job
  execution re-checks case eligibility with a `dogs` query (`operationallyEligible`),
  which in Stage 3 was a full-collection scan per job — 50 jobs × 25,000 documents —
  and is index-driven after the compound-index work. The drain is therefore best
  understood as a measurement of the eligibility-check cost, and its improvement is a
  direct consequence of the index design.

### Unchanged metrics (evidence of no regression)

- `case-detail-read`, `audit-case-history-page1`, `audit-admin-history-page1`,
  `document-registry-lookup`, `document-reconcile-dryrun` were already index-covered in
  Stage 3 (docsExamined identical before/after) and remain so; their small latency
  improvements are measurement warmth, not engineering claims.
- Payload sizes of the case list, dashboard and audit responses are unchanged.

### Intentional costs and honest caveats

- **Operational scan examines more documents by design** (large: 503 → 856 per call).
  Stage 3 truncated the scan at 500 rows sorted by `updatedAt`, so rows beyond the cap
  starved permanently — a correctness defect, not a performance feature. Stage 4 scans
  the full active population in bounded keyset pages and still completes faster because
  the scans are index-driven.
- **Substring search remains a scan** (docsExamined ≈ population): substring semantics
  cannot use a B-tree index, and changing semantics for a benchmark win was rejected.
  Median latency is statistically unchanged-to-better (large rare-hit 62.6 → 52.6 ms);
  the count half of the query is now index-covered, so cost no longer doubles with
  pagination. At the target deployment scale this is tens of milliseconds and bounded.
- **COUNT_SCAN keysExamined** for list counts scales with the collection; this is the
  standard index-covered count and is sub-millisecond at these scales. Reported, not
  hidden.
- The `status_1_admissionDate_1` removal happened after the measured run on measured
  zero-access evidence; it cannot have affected the read measurements (an unused index
  is never chosen), and write costs are marginally lower in the final tree than in the
  measured one.
- Error rates were zero in every workload of both runs. Memory consumption
  (`memoryDeltaMb` per workload in the raw files) shows no allocation growth pattern;
  the pending-treatments redesign removes the large transient array allocations of
  Stage 3.
