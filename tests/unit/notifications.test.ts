import { describe, expect, it, vi } from 'vitest'
import { getNotificationProvider, SimulatedNotificationProvider } from '@/lib/notifications/provider'
import type { NotificationJobRecord } from '@/models/NotificationJob'

const job = (simulatedOutcome?: string): NotificationJobRecord => ({
  jobKey: 'unit-job',
  idempotencyKey: 'unit-job',
  type: 'manual-notification',
  category: 'manual',
  scheduledFor: new Date(),
  nextAttemptAt: new Date(),
  recipients: [{ userId: 'user', name: 'Synthetic', destinationHash: 'hash', sharedDestination: false }],
  payload: { message: 'synthetic', ...(simulatedOutcome ? { simulatedOutcome } : {}) },
  payloadHash: 'hash',
  status: 'pending',
  attempts: 0,
  maxAttempts: 5,
  provider: 'simulated',
  attemptHistory: [],
  createdAt: new Date(),
  updatedAt: new Date(),
})

describe('notification provider containment', () => {
  it('selects only the simulated provider even when real-provider variables are present', () => {
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'synthetic')
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'synthetic')
    vi.stubEnv('NOTIFICATIONS_ENABLED', 'true')
    vi.stubEnv('VERCEL_ENV', 'production')
    expect(getNotificationProvider().name).toBe('simulated')
    vi.unstubAllEnvs()
  })

  it('deterministically exercises success, retryable, permanent and ambiguous outcomes', async () => {
    const provider = new SimulatedNotificationProvider()
    const input = (scenario?: string, attemptNumber = 1) => ({ job: job(scenario), attemptNumber, dedupeKey: 'unit-key' })
    await expect(provider.deliver(input())).resolves.toMatchObject({ kind: 'success', providerMessageId: expect.stringMatching(/^sim_/) })
    await expect(provider.deliver(input('retryable-failure'))).resolves.toEqual({ kind: 'retryable', errorClass: 'temporary-provider-failure' })
    await expect(provider.deliver(input('retryable-then-success'))).resolves.toEqual({ kind: 'retryable', errorClass: 'temporary-provider-failure' })
    await expect(provider.deliver(input('retryable-then-success', 2))).resolves.toMatchObject({ kind: 'success' })
    await expect(provider.deliver(input('permanent-failure'))).resolves.toEqual({ kind: 'permanent', errorClass: 'permanent-provider-rejection' })
    await expect(provider.deliver(input('ambiguous'))).resolves.toEqual({ kind: 'ambiguous', errorClass: 'uncertain-provider-response' })
    await expect(provider.deliver(input('timeout'))).resolves.toEqual({ kind: 'ambiguous', errorClass: 'timeout' })
    await expect(provider.deliver(input('delay'))).resolves.toMatchObject({ kind: 'success' })
    const firstDuplicate = await provider.deliver(input(undefined, 2))
    const secondDuplicate = await provider.deliver(input(undefined, 3))
    expect(firstDuplicate).toMatchObject({ kind: 'success' })
    expect(secondDuplicate).toMatchObject({ kind: 'success', providerMessageId: firstDuplicate.kind === 'success' ? firstDuplicate.providerMessageId : undefined })
    expect(provider.calls).toHaveLength(10)
  })
})
