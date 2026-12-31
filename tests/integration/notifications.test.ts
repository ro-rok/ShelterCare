import { randomBytes } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as jobDetail } from '@/app/api/notifications/jobs/[id]/route'
import { POST as cancelJob } from '@/app/api/notifications/jobs/[id]/cancel/route'
import { POST as requeueJob } from '@/app/api/notifications/jobs/[id]/requeue/route'
import { GET as listJobs } from '@/app/api/notifications/jobs/route'
import { POST as manualNotify } from '@/app/api/notify/route'
import { POST as runNotifications } from '@/app/api/notify/run/route'
import { POST as transferCase } from '@/app/api/dogs/[id]/transfer-to-ipd/route'
import { POST as notificationSettings } from '@/app/api/users/[id]/notification/route'
import { GET as listStaff } from '@/app/api/users/paravets/route'
import User from '@/models/User'
import NotificationJob from '@/models/NotificationJob'
import { SimulatedNotificationProvider } from '@/lib/notifications/provider'
import { enqueueManualNotifications, runNotificationWorker, scheduleOperationalReminders } from '@/lib/services/notificationJobs'
import { reminderCounts } from '@/lib/services/reminders'
import { admitAbc, admitIpd } from '../fixtures'
import { auditFor, call, database, makeUser, stored, team } from '../helpers'

const key = () => `ntf-${randomBytes(12).toString('hex')}`
const cron = { 'x-cron-secret': process.env.CRON_SECRET }

async function notificationRecipientAdmin() {
  const users = await team()
  await User.findByIdAndUpdate(users.admin.id, { notificationDestination: '+910000009999' })
  return users
}


beforeEach(async () => {
  await database()
  const models = await Promise.all([
    import('@/models/User'), import('@/models/Dog'), import('@/models/NotificationJob'), import('@/models/AuditEvent'), import('@/models/Session'), import('@/models/AdmissionRequest'), import('@/models/DocumentRegistry'), import('@/models/NotificationRequest'),
  ])
  await Promise.all(models.map(model => model.default.collection.deleteMany({})))
})

const adminActor = (admin: { id: string; name: string; email: string }) => ({
  id: admin.id, name: admin.name, email: admin.email, designation: 'doctor' as const, isAdmin: true, sessionId: 'synthetic-session',
})

describe('persistent notification jobs', () => {
  it('queues manual notifications idempotently without exposing recipient contact details', async () => {
    const { admin, doctor } = await notificationRecipientAdmin()
    const headers = { 'idempotency-key': key() }
    const first = await call(manualNotify, { as: admin, body: { message: 'Synthetic shift handoff' }, headers })
    expect(first.status).toBe(202)
    expect(first.json.queued).toBe(true)
    expect(first.json.jobs).toHaveLength(1)
    expect(first.json.jobs[0].recipients[0]).not.toHaveProperty('destinationHash')
    expect(first.json.jobs[0]).not.toHaveProperty('payload')
    expect(first.json.jobs[0]).not.toHaveProperty('leaseOwner')
    expect(first.json.jobs[0]).not.toHaveProperty('leaseId')
    expect(first.json.jobs[0]).not.toHaveProperty('leaseExpiresAt')

    const replay = await call(manualNotify, { as: admin, body: { message: 'Synthetic shift handoff' }, headers })
    expect(replay.status).toBe(202)
    expect(await NotificationJob.countDocuments({ type: 'manual-notification' })).toBe(1)

    const different = await call(manualNotify, { as: admin, body: { message: 'Changed message with same key' }, headers })
    expect(different.status).toBe(409)
    expect(different.json.code).toBe('IDEMPOTENCY_KEY_REUSED')
    expect(await NotificationJob.countDocuments({ type: 'manual-notification' })).toBe(1)
    const secondRecipient = await makeUser('admin')
    await User.findByIdAndUpdate(secondRecipient.id, { notificationDestination: '+910000007777' })
    const changedFanout = await call(manualNotify, { as: admin, body: { message: 'Synthetic shift handoff' }, headers })
    expect(changedFanout.status).toBe(409)
    expect(await NotificationJob.countDocuments({ type: 'manual-notification' })).toBe(1)
    await User.findByIdAndUpdate(admin.id, { notificationsEnabled: false })
    const removedOriginalRecipient = await call(manualNotify, { as: admin, body: { message: 'Synthetic shift handoff' }, headers })
    expect(removedOriginalRecipient.status).toBe(409)
    expect(await NotificationJob.countDocuments({ type: 'manual-notification' })).toBe(1)
    expect((await call(manualNotify, { as: admin, body: { message: 'Missing key' } })).status).toBe(400)
    expect((await call(manualNotify, { as: doctor, body: { message: 'Forbidden' }, headers: { 'idempotency-key': key() } })).status).toBe(403)
    expect((await call(manualNotify, { as: admin, body: { message: 'No arbitrary recipients', to: '+155501' }, headers })).status).toBe(400)
  })

  it('honors administered recipient preferences without exposing the destination in audits', async () => {
    const { admin, doctor } = await team()
    const disabled = await call(notificationSettings, {
      as: admin,
      body: { enabled: false, reason: 'synthetic recipient off duty' },
      params: { id: admin.id },
    })
    expect(disabled.status).toBe(200)
    await admitIpd(doctor, { generalCondition: ['CKD'] })
    expect((await scheduleOperationalReminders()).created).toBe(0)

    const enabled = await call(notificationSettings, {
      as: admin,
      body: { enabled: true, destination: '+91 00000 09999', reason: 'synthetic recipient on call' },
      params: { id: admin.id },
    })
    expect(enabled.status).toBe(200)
    expect((await scheduleOperationalReminders()).created).toBe(1)
    const audits = (await auditFor(admin.id)).filter(event => event.operation === 'staff.notification-settings')
    expect(audits).toHaveLength(2)
    expect(JSON.stringify(audits)).not.toContain('00000 09999')
    expect(audits[1].changes).toMatchObject({ notificationsEnabled: true, destinationConfigured: true })
    const staff = await call(listStaff, { as: admin, query: '?all=true' })
    const recipientRow = staff.json.items.find((user: { _id: string }) => user._id === admin.id)
    expect(recipientRow).toMatchObject({ notificationsEnabled: true, notificationDestinationConfigured: true })
    expect(recipientRow).not.toHaveProperty('notificationDestination')
  })

  it('fails manual notification queueing closed when no eligible recipient is configured', async () => {
    const { admin } = await team()
    const result = await call(manualNotify, {
      as: admin,
      body: { message: 'Synthetic without recipients' },
      headers: { 'idempotency-key': key() },
    })
    expect(result.status).toBe(409)
    expect(result.json.code).toBe('NO_ELIGIBLE_RECIPIENTS')
    expect(await NotificationJob.countDocuments({})).toBe(0)
  })

  it('uses the owner-configured shared operational destination only as a server-side fallback', async () => {
    const { admin, doctor } = await team()
    vi.stubEnv('NOTIFY_TO', '+910000001111')
    try {
      await admitIpd(doctor, { generalCondition: ['CKD'] })
      expect((await scheduleOperationalReminders()).created).toBe(1)
      const job = await NotificationJob.findOne({ 'recipients.userId': admin.id }).lean()
      expect(job?.recipients[0]).toMatchObject({ sharedDestination: true })
      expect(JSON.stringify(job)).not.toContain('+910000001111')
      expect((await runNotificationWorker({}, new SimulatedNotificationProvider())).simulated).toBe(1)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('schedules a deterministic operational reminder once per day and executes it through cron authorization', async () => {
    const { admin, doctor } = await notificationRecipientAdmin()
    await admitIpd(doctor, { generalCondition: ['CKD'] })
    const first = await call(runNotifications, { headers: cron })
    expect(first.status).toBe(200)
    expect(first.json).toMatchObject({ provider: 'simulated', realDelivery: false })
    expect(first.json.scheduled.created).toBe(1)
    expect(first.json.run.simulated).toBe(1)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert', 'recipients.userId': admin.id })).toBe(1)

    const repeat = await call(runNotifications, { headers: cron })
    expect(repeat.json.scheduled.created).toBe(0)
    expect(repeat.json.scheduled.existing).toBe(1)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert' })).toBe(1)
    expect((await call(runNotifications)).status).toBe(401)
    expect((await call(runNotifications, { headers: { 'x-cron-secret': 'wrong-wrong-wrong-wrong' } })).status).toBe(401)
    expect((await call(runNotifications, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, method: 'GET' })).status).toBe(200)
  })

  it('reports dry-run reminder counts using the same active-case eligibility as scheduling', async () => {
    const { doctor } = await team()
    const due = await admitIpd(doctor, { bloodTest: { required: true, tests: [], reports: [] } })
    const released = await admitIpd(doctor, { name: 'Synthetic Released', bloodTest: { required: true, tests: [], reports: [] } })
    await (await import('@/models/Dog')).default.updateOne({ _id: released._id }, { $set: { status: 'released' } })
    expect(due._id).toBeTruthy()
    expect(await reminderCounts()).toEqual({ severe: 0, pendingBlood: 1 })
  })

  it('separates operational reminder identity at the Asia/Kolkata midnight boundary', async () => {
    const { doctor } = await notificationRecipientAdmin()
    await admitIpd(doctor, { generalCondition: ['CKD'] })
    const before = new Date('2026-01-10T18:29:59.000Z') // 2026-01-10 23:59:59 in Kolkata
    const after = new Date('2026-01-10T18:30:00.000Z') // 2026-01-11 00:30:00 in Kolkata
    expect((await scheduleOperationalReminders(before)).created).toBe(1)
    expect((await scheduleOperationalReminders(before)).created).toBe(0)
    expect((await scheduleOperationalReminders(after)).created).toBe(1)
    const keys = (await NotificationJob.find({}).lean()).map(job => job.jobKey).sort()
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
    expect(keys.some(jobKey => jobKey.includes(':2026-01-10:'))).toBe(true)
    expect(keys.some(jobKey => jobKey.includes(':2026-01-11:'))).toBe(true)
  })

  it('does not duplicate or cancel a same-day reminder solely because the case transferred', async () => {
    const { doctor } = await notificationRecipientAdmin()
    const source = await admitAbc(doctor)
    await (await import('@/models/Dog')).default.updateOne({ _id: source._id }, { $set: { severity: 'High' } })
    const now = new Date()
    expect((await scheduleOperationalReminders(now)).created).toBe(1)
    const moved = await call(transferCase, {
      as: doctor,
      body: { expectedVersion: source.version, severity: 'High' },
      headers: { 'idempotency-key': key() },
      params: { id: source._id },
    })
    expect(moved.status).toBe(200)
    const rescheduled = await scheduleOperationalReminders(now)
    expect(rescheduled.created).toBe(0)
    expect(await NotificationJob.countDocuments({ type: 'operational-alert' })).toBe(1)
    const run = await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(run).toMatchObject({ simulated: 1, cancelled: 0 })
  })

  it('cancels an operational job when the case becomes ineligible before execution', async () => {
    const { doctor } = await notificationRecipientAdmin()
    const dog = await admitIpd(doctor, { generalCondition: ['CKD'] })
    expect((await scheduleOperationalReminders()).created).toBe(1)
    await (await import('@/models/Dog')).default.updateOne({ _id: dog._id }, { $set: { status: 'released' } })
    const run = await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(run.cancelled).toBe(1)
    const job = await NotificationJob.findOne({}).lean()
    expect(job).toMatchObject({ status: 'cancelled', lastErrorClass: 'case-ineligible' })
    expect((await stored(dog._id)).status).toBe('released')
  })

  it('cancels delivery when the configured recipient is revoked before execution', async () => {
    const users = await notificationRecipientAdmin()
    const dog = await admitIpd(users.doctor, { generalCondition: ['CKD'] })
    void dog
    expect((await scheduleOperationalReminders()).created).toBe(1)
    await User.findByIdAndUpdate(users.admin.id, { disabledAt: new Date() })
    const run = await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(run.cancelled).toBe(1)
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'cancelled', lastErrorClass: 'recipient-ineligible' })
  })

  it('cancels delivery when the recipient destination changes before execution', async () => {
    const users = await notificationRecipientAdmin()
    await admitIpd(users.doctor, { generalCondition: ['CKD'] })
    expect((await scheduleOperationalReminders()).created).toBe(1)
    await User.findByIdAndUpdate(users.admin.id, { notificationDestination: '+910000008888' })
    const run = await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(run.cancelled).toBe(1)
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'cancelled', lastErrorClass: 'recipient-ineligible' })
  })

  it('retries a temporary failure, then records a simulated successful provider reference', async () => {
    const { admin } = await notificationRecipientAdmin()
    await enqueueManualNotifications(adminActor(admin), 'Synthetic retry', key(), 'retryable-then-success')
    const provider = new SimulatedNotificationProvider()
    const first = await runNotificationWorker({ backoffBaseMs: 60_000 }, provider)
    expect(first.retryable).toBe(1)
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'retryable', attempts: 1 })

    await NotificationJob.updateOne({}, { $set: { nextAttemptAt: new Date(Date.now() - 1) } })
    const second = await runNotificationWorker({ backoffBaseMs: 60_000 }, provider)
    expect(second.simulated).toBe(1)
    expect(provider.calls).toHaveLength(2)
    const job = await NotificationJob.findOne({}).lean()
    expect(job).toMatchObject({ status: 'simulated', attempts: 2 })
    expect(job?.providerMessageId).toMatch(/^sim_/)
    expect(job?.attemptHistory).toHaveLength(2)
  })

  it('distinguishes permanent failure, retry exhaustion, and uncertain delivery', async () => {
    const { admin } = await notificationRecipientAdmin()
    await enqueueManualNotifications(adminActor(admin), 'permanent synthetic', key(), 'permanent-failure')
    await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'failed', lastErrorClass: 'permanent-provider-rejection' })
    await NotificationJob.deleteMany({})

    await enqueueManualNotifications(adminActor(admin), 'exhaust synthetic', key(), 'retryable-failure')
    await NotificationJob.updateOne({}, { $set: { maxAttempts: 1 } })
    await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'failed', lastErrorClass: 'retry-exhausted' })
    await NotificationJob.deleteMany({})

    await enqueueManualNotifications(adminActor(admin), 'uncertain synthetic', key(), 'ambiguous')
    const run = await runNotificationWorker({}, new SimulatedNotificationProvider())
    expect(run.uncertain).toBe(1)
    expect(await NotificationJob.findOne({}).lean()).toMatchObject({ status: 'uncertain', attempts: 1, lastErrorClass: 'uncertain-provider-response' })
  })

  it('lists, inspects, requeues and cancels eligible jobs with audit history', async () => {
    const { admin, doctor } = await notificationRecipientAdmin()
    await enqueueManualNotifications(adminActor(admin), 'management synthetic', key(), 'permanent-failure')
    const job = await NotificationJob.findOne({}).lean()
    const id = String(job!._id)
    await runNotificationWorker({}, new SimulatedNotificationProvider())

    expect((await call(listJobs, { as: doctor })).status).toBe(403)
    expect((await call(listJobs, { as: admin, query: '?status=not-a-status' })).status).toBe(400)
    expect((await call(listJobs, { as: admin, query: '?unexpected=1' })).status).toBe(400)
    const listed = await call(listJobs, { as: admin })
    expect(listed.status).toBe(200)
    expect(listed.json.items[0]).toMatchObject({ id, status: 'failed' })
    expect((await call(jobDetail, { as: admin, params: { id } })).json.job.attemptHistory).toHaveLength(1)

    const requeued = await call(requeueJob, { as: admin, body: { reason: 'operator verified synthetic' }, params: { id } })
    expect(requeued.status).toBe(200)
    expect(requeued.json.job.status).toBe('pending')
    expect(requeued.json.job).not.toHaveProperty('lastErrorClass')
    const cancelled = await call(cancelJob, { as: admin, body: { reason: 'operator cancelled synthetic' }, params: { id } })
    expect(cancelled.status).toBe(200)
    expect(cancelled.json.job.status).toBe('cancelled')
    const operations = (await auditFor(id)).map(event => event.operation)
    expect(operations).toEqual(expect.arrayContaining(['notification.requeue', 'notification.cancel']))
    expect((await call(cancelJob, { as: admin, body: { reason: 'cancel twice synthetic' }, params: { id } })).status).toBe(409)
  })
})
