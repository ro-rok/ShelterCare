import mongoose from 'mongoose'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationJob from '@/models/NotificationJob'
import User from '@/models/User'
import type { DeliveryInput, DeliveryOutcome, NotificationProvider } from '@/lib/notifications/provider'
import { cancelNotificationJob, runNotificationWorker, scheduleOperationalReminders } from '@/lib/services/notificationJobs'
import { resolveNotificationRecipients } from '@/lib/notifications/recipients'
import { admitIpd } from '../fixtures'
import { database, makeUser } from '../helpers'

const actor = { id: '', name: 'Synthetic Admin', email: 'admin@example.test', designation: 'doctor' as const, isAdmin: true, sessionId: 'db-test' }

let recipientSnapshot = { userId: '', name: 'Synthetic Recipient', destinationHash: 'hash', sharedDestination: false }
const recipient = () => recipientSnapshot

async function createJob(key: string, overrides: Record<string, unknown> = {}) {
  return NotificationJob.create({
    jobKey: key,
    idempotencyKey: key,
    type: 'manual-notification',
    category: 'manual',
    scheduledFor: new Date(Date.now() - 1000),
    nextAttemptAt: new Date(Date.now() - 1000),
    recipients: [recipient()],
    payload: { message: `synthetic ${key}` },
    payloadHash: key,
    status: 'pending',
    attempts: 0,
    maxAttempts: 5,
    provider: 'simulated',
    attemptHistory: [],
    ...overrides,
  })
}

beforeEach(async () => {
  await database()
  for (const model of [NotificationJob, User]) await model.collection.deleteMany({})
  await mongoose.connection.collection('dogs')?.deleteMany({})
  await mongoose.connection.collection('auditevents')?.deleteMany({})
  await mongoose.connection.collection('sessions')?.deleteMany({})
  await mongoose.connection.collection('notificationrequests')?.deleteMany({})
  await mongoose.connection.collection('scanstates')?.deleteMany({})
  await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })
  const user = await makeUser('admin')
  await User.findByIdAndUpdate(user.id, { notificationDestination: '+910000009999' })
  recipientSnapshot = (await resolveNotificationRecipients())[0]
})

describe('notification job scheduling and leases against a real replica set', () => {
  it('creates exactly one durable row for simultaneous deterministic scheduling', async () => {
    const doctor = await makeUser('doctor')
    await admitIpd(doctor, { generalCondition: ['CKD'] })
    const now = new Date('2026-01-01T18:45:00.000Z') // already the next shelter day in Asia/Kolkata
    const results = await Promise.all(Array.from({ length: 8 }, () => scheduleOperationalReminders(now)))
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(1)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert' })).toBe(1)

    const sameShelterDay = new Date('2026-01-01T19:15:00.000Z')
    expect((await scheduleOperationalReminders(sameShelterDay)).created).toBe(0)
    const nextShelterDay = new Date('2026-01-01T18:35:00.000Z')
    expect((await scheduleOperationalReminders(nextShelterDay)).created).toBe(0)
    expect((await scheduleOperationalReminders(new Date('2026-01-02T18:35:00.000Z'))).created).toBe(1)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert' })).toBe(2)
  })

  it('lets only one simultaneous worker claim a due job', async () => {
    await createJob('claim-race')
    let calls = 0
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(input: DeliveryInput): Promise<DeliveryOutcome> {
        calls += 1
        await new Promise(resolve => setTimeout(resolve, 80))
        return { kind: 'success', providerMessageId: `race-${input.attemptNumber}` }
      },
    }
    const [first, second] = await Promise.all([
      runNotificationWorker({ workerId: 'worker-a' }, provider),
      runNotificationWorker({ workerId: 'worker-b' }, provider),
    ])
    expect(first.claimed + second.claimed).toBe(1)
    expect(calls).toBe(1)
    expect(await NotificationJob.findOne({ jobKey: 'claim-race' }).lean()).toMatchObject({ status: 'simulated', attempts: 1 })
  })

  it('does not strand uninspected jobs under a lease when the worker time budget is exhausted', async () => {
    await createJob('budget-exhausted')
    const run = await runNotificationWorker({ workerId: 'budget-worker', workBudgetMs: 0 })
    expect(run).toMatchObject({ claimed: 0, exhausted: true })
    expect(await NotificationJob.findOne({ jobKey: 'budget-exhausted' }).lean()).toMatchObject({ status: 'pending' })
  })

  it('recovers a due job whose claimed lease expired', async () => {
    await createJob('expired-lease', {
      status: 'claimed',
      leaseOwner: 'crashed-worker',
      leaseId: 'crashed-lease',
      leaseExpiresAt: new Date(Date.now() - 1000),
      claimedAt: new Date(Date.now() - 10_000),
    })
    const run = await runNotificationWorker({ workerId: 'recovery-worker' })
    expect(run.claimed).toBe(1)
    expect(run.simulated).toBe(1)
    const recovered = await NotificationJob.findOne({ jobKey: 'expired-lease' }).lean()
    expect(recovered).toMatchObject({ status: 'simulated' })
    expect(recovered?.leaseOwner).toBeUndefined()
    expect(recovered?.leaseId).toBeUndefined()
  })

  it('does not invoke the provider again for an interrupted in-flight delivery', async () => {
    await createJob('interrupted-delivery', {
      status: 'claimed',
      attempts: 1,
      leaseOwner: 'crashed-worker',
      leaseId: 'crashed-lease',
      leaseExpiresAt: new Date(Date.now() - 1000),
      claimedAt: new Date(Date.now() - 10_000),
      deliveryStartedAt: new Date(Date.now() - 9_000),
    })
    let calls = 0
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(): Promise<DeliveryOutcome> {
        calls += 1
        return { kind: 'success', providerMessageId: 'must-not-be-called' }
      },
    }
    const run = await runNotificationWorker({ workerId: 'recovery-worker' }, provider)
    expect(run).toMatchObject({ claimed: 1, uncertain: 1 })
    expect(calls).toBe(0)
    const job = await NotificationJob.findOne({ jobKey: 'interrupted-delivery' }).lean()
    expect(job).toMatchObject({ status: 'uncertain', attempts: 1, lastErrorClass: 'interrupted-delivery' })
    expect(job?.deliveryStartedAt).toBeUndefined()
    expect(job?.providerMessageId).toBeUndefined()
  })

  it('fences a stale worker after another worker owns the lease', async () => {
    await createJob('fenced-job')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let calls = 0
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(): Promise<DeliveryOutcome> {
        calls += 1
        await gate
        return { kind: 'success', providerMessageId: 'stale-should-not-be-written' }
      },
    }
    const running = runNotificationWorker({ workerId: 'stale-worker' }, provider)
    for (let i = 0; i < 100 && calls === 0; i++) await new Promise(resolve => setTimeout(resolve, 10))
    expect(calls).toBe(1)
    await NotificationJob.updateOne({ jobKey: 'fenced-job' }, { $set: { leaseOwner: 'replacement-worker', leaseId: 'replacement-lease', leaseExpiresAt: new Date(Date.now() + 60_000) } })
    release()
    const result = await running
    expect(result.stale).toBeGreaterThanOrEqual(1)
    const job = await NotificationJob.findOne({ jobKey: 'fenced-job' }).lean()
    expect(job).toMatchObject({ status: 'claimed', leaseOwner: 'replacement-worker', leaseId: 'replacement-lease' })
    expect(job?.providerMessageId).toBeUndefined()
    expect(job?.attemptHistory).toHaveLength(0)
  })

  it('schedules retry backoff inside the documented bounded exponential window', async () => {
    await createJob('bounded-backoff')
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(): Promise<DeliveryOutcome> {
        return { kind: 'retryable', errorClass: 'temporary-provider-failure' }
      },
    }
    const before = Date.now()
    const run = await runNotificationWorker({ workerId: 'backoff-worker', backoffBaseMs: 1_000 }, provider)
    expect(run.retryable).toBe(1)
    const job = await NotificationJob.findOne({ jobKey: 'bounded-backoff' }).lean()
    const delay = job!.nextAttemptAt.getTime() - before
    expect(delay).toBeGreaterThanOrEqual(1_000)
    expect(delay).toBeLessThan(2_000)
  })

  it('bounds a hung provider invocation and records the outcome as uncertain', async () => {
    await createJob('hung-provider')
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(): Promise<DeliveryOutcome> {
        return new Promise<DeliveryOutcome>(() => undefined)
      },
    }
    const started = Date.now()
    const run = await runNotificationWorker({ workerId: 'timeout-worker', deliveryTimeoutMs: 20 }, provider)
    expect(Date.now() - started).toBeLessThan(1_000)
    expect(run).toMatchObject({ claimed: 1, uncertain: 1 })
    expect(await NotificationJob.findOne({ jobKey: 'hung-provider' }).lean()).toMatchObject({ status: 'uncertain', lastErrorClass: 'delivery-timeout' })
  })

  it('does not cancel a job after a worker has claimed it, but cancels a pending job before claiming', async () => {
    const pending = await createJob('cancel-before-worker')
    actor.id = String(new mongoose.Types.ObjectId())
    await expect(cancelNotificationJob(actor, String(pending._id), 'cancel before worker synthetic', 'req-1')).resolves.toMatchObject({ status: 'cancelled' })
    expect((await runNotificationWorker()).claimed).toBe(0)

    const active = await createJob('cancel-during-worker')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let calls = 0
    const provider: NotificationProvider = {
      name: 'simulated',
      async deliver(): Promise<DeliveryOutcome> {
        calls += 1
        await gate
        return { kind: 'success', providerMessageId: 'active-finished' }
      },
    }
    const running = runNotificationWorker({ workerId: 'active-worker' }, provider)
    for (let i = 0; i < 100 && calls === 0; i++) await new Promise(resolve => setTimeout(resolve, 10))
    await expect(cancelNotificationJob(actor, String(active._id), 'cancel during worker synthetic', 'req-2')).rejects.toMatchObject({ code: 'JOB_ACTIVE' })
    release()
    await running
    expect(await NotificationJob.findById(active._id).lean()).toMatchObject({ status: 'simulated', providerMessageId: 'active-finished' })
  })
})

describe('resumable operational scanning', () => {
  it('reaches every active case across invocations when the population exceeds the scan budget', async () => {
    const doctor = await makeUser('doctor')
    // More due cases than one invocation's budget: truncation must not starve the tail.
    const population = 12
    for (let index = 0; index < population; index += 1) {
      await admitIpd(doctor, { generalCondition: ['CKD'], severity: 'High' })
    }
    const now = new Date('2026-02-02T04:30:00.000Z')
    const scan = { batchRows: 3, budgetRows: 4 }

    const first = await scheduleOperationalReminders(now, scan)
    expect(first.passCompleted).toBe(false)
    expect(first.scannedRows).toBe(4)
    const afterFirst = await NotificationJob.countDocuments({ type: 'operational-alert' })
    expect(afterFirst).toBeGreaterThan(0)
    expect(afterFirst).toBeLessThan(population)

    // Repeated bounded invocations make progress and eventually cover the population.
    let passCompleted = false
    for (let invocation = 0; invocation < population + 2 && !passCompleted; invocation += 1) {
      const outcome = await scheduleOperationalReminders(now, scan)
      passCompleted = outcome.passCompleted
    }
    expect(passCompleted).toBe(true)
    // Exactly one job per case for the day: no starvation, no duplication.
    expect(await NotificationJob.countDocuments({ type: 'operational-alert', category: 'high-severity' })).toBe(population)

    // A completed pass resets the cursor, so the next run starts from the beginning.
    const fresh = await scheduleOperationalReminders(now, scan)
    expect(fresh.created).toBe(0)
    expect(fresh.scannedRows).toBeGreaterThan(0)
  })

  it('completes small populations in a single pass', async () => {
    const doctor = await makeUser('doctor')
    await admitIpd(doctor, { generalCondition: ['CKD'], severity: 'High' })
    const outcome = await scheduleOperationalReminders(new Date('2026-02-03T04:30:00.000Z'), { batchRows: 500, budgetRows: 5_000 })
    expect(outcome.passCompleted).toBe(true)
    expect(outcome.created).toBe(1)
  })

  it('does not duplicate jobs when scans overlap the keyspace boundary', async () => {
    const doctor = await makeUser('doctor')
    for (let index = 0; index < 6; index += 1) {
      await admitIpd(doctor, { generalCondition: ['CKD'], severity: 'High' })
    }
    const now = new Date('2026-02-04T04:30:00.000Z')
    // Budget almost covering the population forces a wrap that re-scans the prefix.
    for (let invocation = 0; invocation < 8; invocation += 1) {
      await scheduleOperationalReminders(now, { batchRows: 2, budgetRows: 5 })
    }
    expect(await NotificationJob.countDocuments({ type: 'operational-alert', category: 'high-severity' })).toBe(6)
  })
})

describe('independent review regression: fan-out failure containment', () => {
  it('propagates infrastructure failures and never commits the scan cursor past unscheduled rows', async () => {
    const doctor = await makeUser('doctor')
    for (let index = 0; index < 5; index += 1) {
      await admitIpd(doctor, { generalCondition: ['CKD'], severity: 'High' })
    }
    const now = new Date('2026-03-01T04:30:00.000Z')

    // A mid-pass infrastructure failure surfacing on the fan-out write must surface as an
    // error rather than being silently counted as "existing". (A plain command error is used
    // rather than a dropped connection because retryWrites legitimately hides those.)
    await mongoose.connection.db!.admin().command({
      configureFailPoint: 'failCommand', mode: { times: 1 }, data: { failCommands: ['update'], errorCode: 2 },
    })
    await expect(scheduleOperationalReminders(now, { batchRows: 2, budgetRows: 4 })).rejects.toBeTruthy()
    await mongoose.connection.db!.admin().command({ configureFailPoint: 'failCommand', mode: 'off' })

    // A non-bulk-write failure (network selection, timeout, shutdown) must propagate too:
    // before the fix it was silently miscounted as duplicate work and the cursor advanced.
    const networkish = Object.assign(new Error('synthetic server selection failure'), { name: 'MongoServerSelectionError' })
    const bulk = vi.spyOn(NotificationJob, 'bulkWrite').mockRejectedValueOnce(networkish)
    await expect(scheduleOperationalReminders(now, { batchRows: 2, budgetRows: 4 })).rejects.toBe(networkish)
    bulk.mockRestore()

    // Nothing durable was written by the failed run.
    expect(await mongoose.connection.collection('scanstates')!.countDocuments({})).toBe(0)

    // The retried pass covers the whole population: no rows were stranded behind a cursor.
    let passCompleted = false
    for (let invocation = 0; invocation < 8 && !passCompleted; invocation += 1) {
      passCompleted = (await scheduleOperationalReminders(now, { batchRows: 2, budgetRows: 4 })).passCompleted
    }
    expect(passCompleted).toBe(true)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert', category: 'high-severity' })).toBe(5)
  })

  it('treats pre-migration records without a status as active for scanning and execution eligibility', async () => {
    // A legacy record inserted before the status field existed: the write paths treat it
    // as open, so reminders must scan it and the worker must not cancel its jobs.
    const legacyCaseId = 'legacy-no-status-case'
    await mongoose.connection.collection('dogs')!.insertOne({
      caseId: legacyCaseId,
      name: 'Legacy',
      caseType: 'ipd-opd',
      severity: 'High',
      generalCondition: ['CKD'],
      admissionDate: new Date('2026-01-01T00:00:00.000Z'),
      treatments: [],
      photos: [],
      prescriptionImages: [],
      prescriptionPdfs: [],
      version: 0,
      archivedAt: null,
      createdAt: new Date('2026-01-01T02:00:00.000Z'),
      updatedAt: new Date('2026-01-01T02:00:00.000Z'),
    })
    const now = new Date('2026-03-02T04:30:00.000Z')
    const scheduled = await scheduleOperationalReminders(now)
    expect(scheduled.created).toBeGreaterThan(0)
    const job = await NotificationJob.findOne({ caseId: legacyCaseId, type: 'operational-alert' }).lean()
    expect(job).toBeTruthy()

    const run = await runNotificationWorker({ workerId: 'legacy-worker' })
    expect(run.claimed).toBeGreaterThan(0)
    const after = await NotificationJob.findById(job!._id).lean()
    expect(after!.status).not.toBe('cancelled')
    expect(after!.status).toBe('simulated')
  })
})
