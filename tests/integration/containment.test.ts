import { beforeAll, describe, expect, it, vi } from 'vitest'

import { POST as run } from '@/app/api/notify/run/route'
import { POST as notify } from '@/app/api/notify/route'
import { POST as reminders } from '@/app/api/reminders/route'
import { POST as uploadPdf } from '@/app/api/upload/pdf/route'
import { POST as upload } from '@/app/api/upload/route'
import { cloudinary } from '@/lib/cloudinary'
import { admitIpd } from '../fixtures'
import { call, team, type TestUser } from '../helpers'

let admin: TestUser, paravet: TestUser
beforeAll(async () => {
  ;({ admin, paravet } = await team())
  await admitIpd(admin, { generalCondition: ['CKD'] })
})

const fetchSpy = vi.spyOn(globalThis, 'fetch')
const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(32)])
const form = (bytes: Buffer, name: string, type: string) => {
  const data = new FormData()
  data.append('file', new File([new Uint8Array(bytes)], name, { type }))
  return data
}
const noProviderCalls = () => {
  expect(fetchSpy).not.toHaveBeenCalled()
}

describe('legacy upload endpoints', () => {
  const uploader = vi.spyOn(cloudinary.uploader, 'upload')

  it('are permanently disabled so they cannot create untracked public provider assets', async () => {
    for (const [handler, raw] of [
      [upload, form(png, 'a.png', 'image/png')],
      [uploadPdf, form(png, 'a.pdf', 'application/pdf')],
    ] as const) {
      const result = await call(handler, { as: paravet, raw })
      expect(result).toMatchObject({ status: 410, json: { code: 'UPLOAD_ENDPOINT_REMOVED' } })
      expect(result.json).not.toHaveProperty('url')
    }
    expect(uploader).not.toHaveBeenCalled()
  })

  it('do not accept JSON URL-fetch requests or oversized legacy uploads', async () => {
    expect((await call(upload, { as: admin, body: { file: 'http://169.254.169.254/latest/meta-data' } })).status).toBe(410)
    const big = Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)])
    expect((await call(upload, { as: admin, raw: form(big, 'big.png', 'image/png') })).status).toBe(410)
    expect(uploader).not.toHaveBeenCalled()
  })
})

describe('notifications', () => {
  const cron = () => ({ 'x-cron-secret': process.env.CRON_SECRET!, origin: undefined })

  it('queues only simulated jobs even when real-provider credentials are present', async () => {
    vi.stubEnv('NOTIFY_TO', '+911111111111')
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'synthetic')
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'synthetic')
    vi.stubEnv('WHATSAPP_CLOUD_API_TOKEN', 'synthetic')
    vi.stubEnv('NOTIFICATIONS_ENABLED', 'true')
    vi.stubEnv('VERCEL_ENV', 'production')
    try {
      const result = await call(notify, {
        as: admin,
        body: { message: 'synthetic containment' },
        headers: { 'idempotency-key': 'containment-00000001' },
      })
      expect(result.status).toBe(202)
      expect(result.json.jobs[0]).toMatchObject({ provider: 'simulated', status: 'pending' })
      expect(result.json.jobs[0]).not.toHaveProperty('payload')
      noProviderCalls()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('fails closed when recipient-protection configuration is missing', async () => {
    const secret = process.env.JWT_SECRET
    delete process.env.JWT_SECRET
    try {
      const result = await call(notify, {
        as: admin,
        body: { message: 'synthetic containment without jwt' },
        headers: { 'idempotency-key': 'containment-no-jwt-01' },
      })
      expect(result.status).toBe(503)
      expect(result.json.code).toBe('NOT_CONFIGURED')
    } finally {
      process.env.JWT_SECRET = secret
    }
  })

  it('does not accept a caller-chosen recipient and requires an idempotency key', async () => {
    expect((await call(notify, { as: admin, body: { to: '+910000000000', message: 'synthetic' }, headers: { 'idempotency-key': 'containment-00000002' } })).status).toBe(400)
    expect((await call(notify, { as: admin, body: { message: 'synthetic' } })).status).toBe(400)
    noProviderCalls()
  })

  it('requires the scheduler secret, and refuses all calls when none is configured', async () => {
    expect((await call(run, { method: 'POST' })).status).toBe(401)
    expect((await call(run, { method: 'POST', headers: { 'x-cron-secret': 'wrong' } })).status).toBe(401)
    expect((await call(run, { method: 'POST', as: admin })).status).toBe(401)
    const secret = process.env.CRON_SECRET
    delete process.env.CRON_SECRET
    expect((await call(run, { method: 'POST' })).status).toBe(503)
    expect((await call(reminders, { method: 'POST' })).status).toBe(503)
    // A repetitive low-entropy value must be rejected as if unset; built dynamically so
    // the repository secret scan does not mistake the fixture for a real credential.
    const weak = 'a'.repeat(16)
    process.env.CRON_SECRET = weak
    expect((await call(run, { method: 'POST', headers: { 'x-cron-secret': weak } })).status).toBe(503)
    process.env.CRON_SECRET = secret
  })

  it('schedules persistent jobs without external delivery; reminders remain a dry-run count', async () => {
    const result = await call(run, { method: 'POST', headers: cron() })
    expect(result.status).toBe(200)
    expect(result.json.provider).toBe('simulated')
    expect(result.json.realDelivery).toBe(false)
    expect((await call(reminders, { method: 'POST', headers: cron() })).json).toEqual({ severe: 1, pendingBlood: 0, sent: 0, dryRun: true })
    noProviderCalls()
  })
})
