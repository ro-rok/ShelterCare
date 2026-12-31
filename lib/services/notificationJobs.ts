import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Types, type QueryFilter } from 'mongoose'
import Dog from '@/models/Dog'
import NotificationJob, { type NotificationJobRecord } from '@/models/NotificationJob'
import NotificationRequest from '@/models/NotificationRequest'
import { conflict, invalid, notFound } from '../api/errors'
import { shelterDay } from '../domain/calendar'
import { recipientDestinationMatches, resolveNotificationRecipients } from '../notifications/recipients'
import { getNotificationProvider, type NotificationProvider, type DeliveryOutcome } from '../notifications/provider'
import type { Actor } from '../security/session'
import { actorRef, recordAudit } from './audit'
import type { CaseData } from './caseState'
import { bloodTestDue, scanOperationalAlerts, type DueAlertCandidate } from './reminders'
import { ensureIndexes, inTransaction } from './transaction'

const DEFAULT_MAX_ATTEMPTS = 5
const DEFAULT_LEASE_MS = 60_000
const DEFAULT_BATCH = 20
const BACKOFF_BASE_MS = 30_000
const BACKOFF_CAP_MS = 15 * 60_000
const WORKER_TIME_BUDGET_MS = 20_000
const DELIVERY_TIMEOUT_MS = 8_000

const hash = (value: string) => createHash('sha256').update(value).digest('hex')

export function publicNotificationJob(job: NotificationJobRecord & { _id?: unknown }) {
  return {
    id: String(job._id),
    type: job.type,
    category: job.category,
    caseId: job.caseId,
    recordId: job.recordId,
    scheduledFor: job.scheduledFor,
    nextAttemptAt: job.nextAttemptAt,
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    lastErrorClass: job.lastErrorClass,
    provider: job.provider,
    providerMessageId: job.providerMessageId,
    recipients: (job.recipients as Array<{ userId: string; name: string }> | undefined)?.map(recipient => ({ userId: recipient.userId, name: recipient.name })),
    attemptHistory: (job.attemptHistory as unknown as Array<Record<string, unknown>> | undefined)?.slice(-10),
    cancelledAt: job.cancelledAt,
    cancellationReason: job.cancellationReason,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  }
}

function jobPayload(message: string, simulatedOutcome?: string) {
  return {
    payload: { message: message.slice(0, 1000), ...(simulatedOutcome ? { simulatedOutcome } : {}) },
    payloadHash: hash(JSON.stringify({ message, simulatedOutcome: simulatedOutcome ?? null })),
  }
}

async function insertJobIfAbsent(values: Record<string, unknown>) {
  const result = await NotificationJob.updateOne(
    { jobKey: values.jobKey as string },
    { $setOnInsert: values },
    { upsert: true },
  )
  if (result.upsertedCount) return { created: true }
  return { created: false }
}

/**
 * Deterministic operational identities prevent duplicate scheduling across overlapping
 * cron runs. The scan is resumable: when the active population exceeds one invocation's
 * budget, the durable cursor carries over so later cases are reached by later runs
 * instead of starving. Fan-out upserts are batched: a scan with many due alerts costs
 * a bounded number of round trips rather than one per alert-recipient pair.
 */
async function fanoutAlertPage(alerts: DueAlertCandidate[], recipients: Awaited<ReturnType<typeof resolveNotificationRecipients>>, now: Date, day: string) {
  // Fan-out runs per scan page: memory stays bounded at any population size, and because
  // the scan visitor executes before the cursor can advance past a page, a failure here
  // never strands rows behind a committed cursor — the next invocation re-scans them and
  // retries the same idempotent upserts.
  const operations = []
  for (const alert of alerts) {
    for (const recipient of recipients) {
      const logical = `operational:${alert.category}:${alert.caseId}:${day}:${recipient.userId}`
      operations.push({
        updateOne: {
          filter: { jobKey: logical },
          update: {
            $setOnInsert: {
              jobKey: logical,
              idempotencyKey: logical,
              type: 'operational-alert',
              category: alert.category,
              caseId: alert.caseId,
              recordId: alert.recordId,
              scheduledFor: now,
              nextAttemptAt: now,
              recipients: [recipient],
              ...jobPayload(alert.message),
              status: 'pending',
              attempts: 0,
              maxAttempts: DEFAULT_MAX_ATTEMPTS,
              provider: 'simulated',
              attemptHistory: [],
            },
          },
          upsert: true,
        },
      })
    }
  }
  let created = 0
  for (let offset = 0; offset < operations.length; offset += 500) {
    const chunk = operations.slice(offset, offset + 500)
    try {
      const outcome = await NotificationJob.bulkWrite(chunk, { ordered: false })
      created += outcome.upsertedCount ?? 0
    } catch (error) {
      // Tolerate only fully-explained duplicate-key races: unordered upserts can race a
      // concurrent scheduler, in which case the command completes and every failed write
      // carries code 11000. Anything else — a network failure (no write errors at all), a
      // command-level failure (an empty error list: nothing is explained) or a single
      // non-duplicate write error — must propagate so the scan aborts before the cursor
      // commits past rows whose jobs were never written. Structural typing rather than
      // instanceof keeps the check correct across duplicated driver copies.
      const bulk = error as { writeErrors?: Array<{ code?: number }>; result?: { upsertedCount?: number } }
      const writeErrors = Array.isArray(bulk.writeErrors) ? bulk.writeErrors : []
      if (!writeErrors.length || writeErrors.some(item => item.code !== 11000)) throw error
      created += bulk.result?.upsertedCount ?? 0
    }
  }
  return { attempted: operations.length, created }
}

export async function scheduleOperationalReminders(
  now = new Date(),
  scanOptions: { batchRows?: number; budgetRows?: number } = {},
): Promise<{ scannedAlerts: number; scannedRows: number; passCompleted: boolean; created: number; existing: number; recipients: number }> {
  await ensureIndexes()
  const recipients = await resolveNotificationRecipients()
  const day = shelterDay(now)
  let attempted = 0
  let created = 0
  const scan = await scanOperationalAlerts(now, recipients.length
    ? {
        ...scanOptions,
        visit: async alerts => {
          const page = await fanoutAlertPage(alerts, recipients, now, day)
          attempted += page.attempted
          created += page.created
        },
      }
    : scanOptions)
  return {
    scannedAlerts: scan.alerts.length,
    scannedRows: scan.scannedRows,
    passCompleted: scan.passCompleted,
    created,
    existing: attempted - created,
    recipients: recipients.length,
  }
}

/** Manual admin notifications are queued, never synchronously sent; recipients remain server-resolved. */
export async function enqueueManualNotifications(actor: Actor, message: string, idempotencyKey: string, simulatedOutcome?: string) {
  await ensureIndexes()
  const recipients = await resolveNotificationRecipients()
  if (!recipients.length) throw conflict('NO_ELIGIBLE_RECIPIENTS', 'No enabled administrator notification recipient is configured')
  const now = new Date()
  const recipientIds = recipients.map(item => item.userId).sort()
  const canonicalHash = hash(JSON.stringify({
    message,
    simulatedOutcome: simulatedOutcome ?? null,
    recipients: recipientIds,
  }))
  const requestKey = `manual:${actor.id}:${idempotencyKey}`
  let canonicalRequest
  try {
    canonicalRequest = await NotificationRequest.create({ _id: requestKey, requestHash: canonicalHash, recipientIds })
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
    canonicalRequest = await NotificationRequest.findById(requestKey).lean()
  }
  if (!canonicalRequest || canonicalRequest.requestHash !== canonicalHash) {
    throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different notification request')
  }

  const jobs = []
  for (const recipient of recipients) {
    const logical = `${requestKey}:${recipient.userId}`
    const values = {
      jobKey: logical,
      idempotencyKey: logical,
      type: 'manual-notification',
      category: 'manual',
      scheduledFor: now,
      nextAttemptAt: now,
      recipients: [recipient],
      ...jobPayload(message, simulatedOutcome),
      payloadHash: canonicalHash,
      status: 'pending',
      attempts: 0,
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
      provider: 'simulated',
      attemptHistory: [],
    }
    await insertJobIfAbsent(values)
    const stored = await NotificationJob.findOne({ jobKey: logical }).lean()
    if (stored && stored.payloadHash !== values.payloadHash) {
      throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different notification request')
    }
    jobs.push(stored)
  }
  return jobs.filter(Boolean).map(job => publicNotificationJob(job!))
}

function backoffAt(jobKey: string, attempt: number, now: Date, baseMs = BACKOFF_BASE_MS) {
  const exponential = Math.min(BACKOFF_CAP_MS, baseMs * 2 ** Math.max(0, attempt - 1))
  const jitter = Number.parseInt(createHash('sha256').update(`${jobKey}:${attempt}`).digest('hex').slice(0, 4), 16) % Math.max(1, Math.floor(exponential / 5))
  return new Date(now.getTime() + exponential + jitter)
}

interface ClaimedJob {
  job: NotificationJobRecord & { _id: Types.ObjectId }
  leaseId: string
}

async function claimDueJobs(limit: number, workerId: string, leaseMs: number, now: Date): Promise<ClaimedJob[]> {
  const claimed: ClaimedJob[] = []
  for (let index = 0; index < limit; index++) {
    const leaseId = randomUUID()
    const job = await NotificationJob.findOneAndUpdate(
      {
        nextAttemptAt: { $lte: now },
        $or: [
          { status: { $in: ['pending', 'retryable'] } },
          { status: 'claimed', leaseExpiresAt: { $lt: now } },
        ],
      },
      {
        $set: {
          status: 'claimed',
          leaseOwner: workerId,
          leaseId,
          leaseExpiresAt: new Date(now.getTime() + leaseMs),
          claimedAt: now,
        },
      },
      { sort: { nextAttemptAt: 1, _id: 1 }, returnDocument: 'after' },
    ).lean<(NotificationJobRecord & { _id: Types.ObjectId }) | null>()
    if (!job) break
    claimed.push({ job, leaseId })
  }
  return claimed
}

function leaseFilter(job: ClaimedJob, now: Date): QueryFilter<NotificationJobRecord> {
  return {
    _id: job.job._id,
    status: 'claimed',
    leaseId: job.leaseId,
    leaseExpiresAt: { $gt: now },
  }
}

async function appendHistory(filter: QueryFilter<NotificationJobRecord>, outcome: string, errorClass: string | undefined, workerId: string, update: Record<string, unknown>) {
  return NotificationJob.updateOne(filter, {
    ...update,
    $push: {
      attemptHistory: {
        $each: [{ at: new Date(), outcome, errorClass, workerId }],
        $slice: -10,
      },
    },
  })
}

async function cancelAsIneligible(claimed: ClaimedJob, workerId: string, errorClass: string) {
  const now = new Date()
  const written = await appendHistory(leaseFilter(claimed, now), 'ineligible', errorClass, workerId, {
    $set: { status: 'cancelled', lastErrorClass: errorClass, cancelledAt: now, cancellationReason: 'No longer eligible when the worker ran' },
    $unset: { leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1, deliveryStartedAt: 1 },
  })
  return written.modifiedCount === 1
}

async function operationallyEligible(job: NotificationJobRecord, now: Date): Promise<{ eligible: boolean; errorClass?: string }> {
  const recipient = job.recipients[0]
  if (!recipient || !(await recipientDestinationMatches(recipient.userId, recipient.destinationHash))) return { eligible: false, errorClass: 'recipient-ineligible' }
  if (job.type === 'manual-notification') return { eligible: true }
  if (!job.caseId) return { eligible: false, errorClass: 'case-ineligible' }
  const record = await Dog.findOne({
    caseId: job.caseId,
    archivedAt: null,
    status: { $in: ['active', null] },
    transferStatus: { $ne: 'moved-to-ipd' },
  }).sort({ updatedAt: -1 }).lean<CaseData | null>()
  if (!record) return { eligible: false, errorClass: 'case-ineligible' }
  if (job.category === 'high-severity' && record.severity !== 'High') return { eligible: false, errorClass: 'condition-resolved' }
  if (job.category === 'blood-test' && !bloodTestDue(record, now).due) return { eligible: false, errorClass: 'condition-resolved' }
  return { eligible: true }
}

export interface WorkerResult {
  workerId: string
  claimed: number
  simulated: number
  retryable: number
  failed: number
  uncertain: number
  cancelled: number
  stale: number
  exhausted: boolean
}

/** Bounded serverless worker. Provider calls occur outside MongoDB transactions. */
export async function runNotificationWorker(
  { limit = DEFAULT_BATCH, workerId = `worker-${randomBytes(4).toString('hex')}`, leaseMs = DEFAULT_LEASE_MS, now = new Date(), backoffBaseMs = BACKOFF_BASE_MS, deliveryTimeoutMs = DELIVERY_TIMEOUT_MS, workBudgetMs = WORKER_TIME_BUDGET_MS }:
    { limit?: number; workerId?: string; leaseMs?: number; now?: Date; backoffBaseMs?: number; deliveryTimeoutMs?: number; workBudgetMs?: number } = {},
  provider: NotificationProvider = getNotificationProvider(),
): Promise<WorkerResult> {
  await ensureIndexes()
  const bounded = Math.max(1, Math.min(limit, 50))
  const lease = Math.max(5_000, Math.min(leaseMs, 5 * 60_000))
  const started = Date.now()
  const result: WorkerResult = { workerId, claimed: 0, simulated: 0, retryable: 0, failed: 0, uncertain: 0, cancelled: 0, stale: 0, exhausted: false }

  for (let index = 0; index < bounded; index += 1) {
    if (Date.now() - started >= workBudgetMs) {
      result.exhausted = true
      break
    }
    const claimed = (await claimDueJobs(1, workerId, lease, new Date()))[0]
    if (!claimed) break
    result.claimed += 1
    const job = claimed.job
    if (job.deliveryStartedAt) {
      const finishAt = new Date()
      const written = await appendHistory(leaseFilter(claimed, finishAt), 'ambiguous', 'interrupted-delivery', workerId, {
        $set: { status: 'uncertain', lastErrorClass: 'interrupted-delivery' },
        $unset: { leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1, deliveryStartedAt: 1 },
      })
      if (written.modifiedCount) result.uncertain += 1
      else result.stale += 1
      continue
    }

    const eligibility = await operationallyEligible(job, now)
    if (!eligibility.eligible) {
      if (await cancelAsIneligible(claimed, workerId, eligibility.errorClass ?? 'ineligible')) result.cancelled += 1
      else result.stale += 1
      continue
    }

    const attemptStart = new Date()
    const attempt = await NotificationJob.findOneAndUpdate(
      leaseFilter(claimed, attemptStart),
      { $inc: { attempts: 1 }, $set: { deliveryStartedAt: attemptStart } },
      { returnDocument: 'after' },
    ).lean<NotificationJobRecord | null>()
    if (!attempt) {
      result.stale += 1
      continue
    }

    const heartbeat = setInterval(() => {
      void NotificationJob.updateOne(
        leaseFilter(claimed, new Date()),
        { $set: { leaseExpiresAt: new Date(Date.now() + lease) } },
      ).catch(() => undefined)
    }, Math.max(1_000, Math.floor(lease / 3)))
    heartbeat.unref()
    let outcome
    const deliveryBudgetMs = Math.max(10, Math.min(deliveryTimeoutMs, lease - 1_000))
    let deliveryTimer: NodeJS.Timeout | undefined
    try {
      outcome = await Promise.race([
        provider.deliver({ job, attemptNumber: attempt.attempts, dedupeKey: job.idempotencyKey }),
        new Promise<DeliveryOutcome>(resolve => {
          deliveryTimer = setTimeout(() => resolve({ kind: 'ambiguous', errorClass: 'delivery-timeout' }), deliveryBudgetMs)
        }),
      ])
    } catch {
      outcome = { kind: 'ambiguous' as const, errorClass: 'provider-adapter-error' }
    } finally {
      if (deliveryTimer) clearTimeout(deliveryTimer)
      clearInterval(heartbeat)
    }

    const finishAt = new Date()
    const filter = leaseFilter(claimed, finishAt)
    const clearLease = { leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1, deliveryStartedAt: 1 }
    const unset: Record<string, number> = { ...clearLease }
    let historyOutcome = outcome.kind
    let outcomeCounter: 'simulated' | 'retryable' | 'failed' | 'uncertain'
    let set: Record<string, unknown>
    if (outcome.kind === 'success') {
      set = { status: 'simulated', providerMessageId: outcome.providerMessageId }
      unset.lastErrorClass = 1
      outcomeCounter = 'simulated'
    } else if (outcome.kind === 'retryable' && attempt.attempts < job.maxAttempts) {
      set = { status: 'retryable', nextAttemptAt: backoffAt(job.jobKey, attempt.attempts, finishAt, backoffBaseMs), lastErrorClass: outcome.errorClass }
      outcomeCounter = 'retryable'
    } else if (outcome.kind === 'retryable') {
      set = { status: 'failed', lastErrorClass: 'retry-exhausted' }
      outcomeCounter = 'failed'
    } else if (outcome.kind === 'permanent') {
      set = { status: 'failed', lastErrorClass: outcome.errorClass }
      outcomeCounter = 'failed'
    } else {
      historyOutcome = 'ambiguous'
      set = { status: 'uncertain', lastErrorClass: outcome.errorClass }
      outcomeCounter = 'uncertain'
    }
    const merged = { $set: set, $unset: unset }
    const written = await appendHistory(filter, historyOutcome, 'errorClass' in outcome ? outcome.errorClass : undefined, workerId, merged)
    // Counters reflect only writes this worker's lease actually won; a fenced stale
    // worker reports the job as stale instead of double-counting the outcome.
    if (written.modifiedCount) result[outcomeCounter] += 1
    else result.stale += 1
  }
  return result
}

async function loadJob(id: string) {
  if (!Types.ObjectId.isValid(id)) throw invalid('Invalid notification job identifier')
  const job = await NotificationJob.findById(id).lean<(NotificationJobRecord & { _id: Types.ObjectId }) | null>()
  if (!job) throw notFound('Notification job')
  return job
}

export async function listNotificationJobs(query: { page?: number; limit?: number; status?: string; type?: string; caseId?: string }) {
  const page = Math.max(1, query.page ?? 1)
  const limit = Math.max(1, Math.min(query.limit ?? 20, 50))
  const filter: Record<string, unknown> = {}
  if (query.status) filter.status = query.status
  if (query.type) filter.type = query.type
  if (query.caseId) filter.caseId = query.caseId
  const [total, items] = await Promise.all([
    // Collection metadata answers the unfiltered count in constant time; filtered
    // counts still cost a bounded index scan.
    Object.keys(filter).length ? NotificationJob.countDocuments(filter) : NotificationJob.estimatedDocumentCount(),
    NotificationJob.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ])
  return { items: items.map(publicNotificationJob), total, page, pages: Math.max(1, Math.ceil(total / limit)), limit }
}

export async function notificationJobDetail(id: string) {
  return publicNotificationJob(await loadJob(id))
}

/** Administrative cancellation is atomic with respect to workers: claimed jobs are not cancelled. */
export async function cancelNotificationJob(actor: Actor, id: string, reason: string, requestId: string) {
  const job = await loadJob(id)
  if (!['pending', 'retryable', 'uncertain'].includes(job.status)) {
    throw conflict(job.status === 'claimed' ? 'JOB_ACTIVE' : 'JOB_STATE_CONFLICT', `A ${job.status} notification job cannot be cancelled`)
  }
  await inTransaction(async session => {
    const updated = await NotificationJob.updateOne(
      { _id: job._id, status: { $in: ['pending', 'retryable', 'uncertain'] } },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: actorRef(actor), cancellationReason: reason }, $unset: { leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1, deliveryStartedAt: 1 } },
      { session },
    )
    if (!updated.modifiedCount) throw conflict('JOB_ACTIVE', 'The job was claimed by a worker at the same time')
    await recordAudit(session, actor, requestId, [{
      recordType: 'notification', recordId: id, caseId: job.caseId, operation: 'notification.cancel', reason,
      changes: { status: { before: job.status, after: 'cancelled' } },
    }])
  })
  return publicNotificationJob((await loadJob(id)))
}

/** Requeue does not reset attempts or execute a provider call; uncertain jobs require operator judgement first. */
export async function requeueNotificationJob(actor: Actor, id: string, reason: string, requestId: string) {
  const job = await loadJob(id)
  if (!['failed', 'uncertain'].includes(job.status)) throw conflict('JOB_STATE_CONFLICT', `A ${job.status} notification job cannot be requeued`)
  if (job.attempts >= job.maxAttempts) throw conflict('RETRY_EXHAUSTED', 'This job has already reached its maximum attempts')
  await inTransaction(async session => {
    const updated = await NotificationJob.updateOne(
      { _id: job._id, status: job.status },
      { $set: { status: 'pending', nextAttemptAt: new Date() }, $unset: { leaseOwner: 1, leaseId: 1, leaseExpiresAt: 1, claimedAt: 1, deliveryStartedAt: 1, lastErrorClass: 1 } },
      { session },
    )
    if (!updated.modifiedCount) throw conflict('JOB_STATE_CONFLICT', 'The job changed while it was being requeued')
    await recordAudit(session, actor, requestId, [{
      recordType: 'notification', recordId: id, caseId: job.caseId, operation: 'notification.requeue', reason,
      changes: { status: { before: job.status, after: 'pending' }, attempts: job.attempts },
    }])
  })
  return publicNotificationJob((await loadJob(id)))
}
