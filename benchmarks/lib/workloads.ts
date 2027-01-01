/**
 * Workloads invoke the real service functions the API routes call — nothing is
 * re-implemented here, so measurements track production behavior automatically.
 */
import type mongoose from 'mongoose'
import NotificationJob from '@/models/NotificationJob'
import RegisteredDocument from '@/models/DocumentRegistry'
import { listCases, caseStats, pendingTreatments } from '@/lib/services/queries'
import { loadCase, publicCase } from '@/lib/services/caseState'
import { caseAuditHistory, adminAuditHistory } from '@/lib/services/auditHistory'
import { listNotificationJobs, scheduleOperationalReminders, runNotificationWorker } from '@/lib/services/notificationJobs'
import { loadRegisteredDocument, reconcileDocuments } from '@/lib/services/documents'
import { SimulatedNotificationProvider } from '@/lib/notifications/provider'
import type { GeneratedRefs } from './dataset'
import { BENCH_NOW } from './dataset'

export interface WorkloadDef {
  name: string
  repetitions?: number
  warmup?: number
  concurrency?: number
  run(): Promise<unknown>
  notes?: string
}

const sortDefault = { createdAt: -1 } as const

export function buildWorkloads(refs: GeneratedRefs, connection: mongoose.Connection): WorkloadDef[] {
  const sampleRecord = refs.sampleRecordIds[1] ?? refs.sampleRecordIds[0]
  const closedRecord = refs.closedRecordIds[5] ?? refs.closedRecordIds[0]
  const workloads: WorkloadDef[] = [
    {
      name: 'case-list-default-page1',
      run: () => listCases({ page: 1, limit: 12, sort: { ...sortDefault } }),
    },
    {
      name: 'case-list-substring-search-rare-hit',
      run: () => listCases({ page: 1, limit: 12, q: refs.searchNeedle, sort: { ...sortDefault } }),
      notes: `q=${refs.searchNeedle}`,
    },
    {
      name: 'case-list-substring-search-common',
      run: () => listCases({ page: 1, limit: 12, q: 'Bruno', sort: { ...sortDefault } }),
      notes: 'q=Bruno matches a large share of synthetic names',
    },
    {
      name: 'case-list-filtered-active-high',
      run: () => listCases({ page: 1, limit: 12, status: 'active', severity: 'High', sort: { ...sortDefault } }),
    },
    {
      name: 'case-list-deep-page20',
      run: () => listCases({ page: 20, limit: 12, sort: { ...sortDefault } }),
      notes: 'offset pagination probe',
    },
    {
      name: 'dashboard-stats',
      run: () => caseStats(),
      concurrency: 5,
    },
    {
      name: 'pending-treatments-badge',
      run: () => pendingTreatments(),
      concurrency: 5,
      notes: 'polled every 30s per open browser tab in production',
    },
    {
      name: 'case-detail-read',
      run: async () => publicCase(await loadCase(sampleRecord)),
    },
    {
      name: 'audit-case-history-page1',
      run: () => caseAuditHistory(closedRecord, { page: 1, limit: 20 }),
    },
    {
      name: 'audit-admin-history-page1',
      run: () => adminAuditHistory({ page: 1, limit: 20 }),
    },
    {
      name: 'notification-jobs-list',
      run: () => listNotificationJobs({ page: 1, limit: 20 }),
    },
    {
      name: 'notification-operational-scan-warm',
      run: () => scheduleOperationalReminders(BENCH_NOW),
      repetitions: 10,
      notes: 'steady-state scan: jobs for the day already exist, so this measures duplicate-safe rescheduling',
    },
    {
      name: 'document-registry-lookup',
      run: () => RegisteredDocument.findOne({}).limit(1).lean().then(doc => (doc ? loadRegisteredDocument(doc.documentId) : null)),
    },
    {
      name: 'document-reconcile-dryrun',
      run: () => reconcileDocuments({ dryRun: true, limit: 25, now: BENCH_NOW }),
      repetitions: 10,
    },
  ]
  void connection
  return workloads
}

/**
 * Worker throughput is measured as wall-clock time-to-drain: each trial moves a
 * deterministic slice of jobs back to pending/due (untimed), then times one bounded
 * worker invocation. Job rows are restored afterwards so trials are comparable.
 */
export async function measureWorkerDrain(trials: number, batchSize: number): Promise<{ samplesMs: number[]; processed: number[] }> {
  const samplesMs: number[] = []
  const processed: number[] = []
  const provider = new SimulatedNotificationProvider()
  const population = await NotificationJob.find({ status: { $in: ['simulated', 'failed'] } }).sort({ _id: 1 }).limit(trials * batchSize).select('_id').lean()
  for (let trial = 0; trial < trials; trial += 1) {
    const slice = population.slice(trial * batchSize, (trial + 1) * batchSize).map(row => row._id)
    if (!slice.length) break
    await NotificationJob.updateMany(
      { _id: { $in: slice } },
      { $set: { status: 'pending', nextAttemptAt: new Date(Date.now() - 1000) }, $unset: { providerMessageId: 1, deliveryStartedAt: 1, leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1 } },
    )
    const started = performance.now()
    const run = await runNotificationWorker({ limit: batchSize, workerId: `bench-${trial}`, now: new Date() }, provider)
    samplesMs.push(performance.now() - started)
    processed.push(run.simulated + run.failed + run.retryable + run.uncertain + run.cancelled)
    await NotificationJob.updateMany(
      { _id: { $in: slice } },
      { $set: { status: 'simulated', providerMessageId: 'sim_restored' }, $unset: { deliveryStartedAt: 1, leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1 } },
    )
  }
  return { samplesMs, processed }
}
