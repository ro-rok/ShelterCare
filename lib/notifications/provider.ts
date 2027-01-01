import { createHash } from 'node:crypto'
import type { NotificationJobRecord } from '@/models/NotificationJob'

export type DeliveryOutcome =
  | { kind: 'success'; providerMessageId: string }
  | { kind: 'retryable'; errorClass: string }
  | { kind: 'permanent'; errorClass: string }
  | { kind: 'ambiguous'; errorClass: string }

export interface DeliveryInput {
  job: NotificationJobRecord
  attemptNumber: number
  dedupeKey: string
}

export interface NotificationProvider {
  name: 'simulated'
  deliver(input: DeliveryInput): Promise<DeliveryOutcome>
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Deterministic local provider. It never performs network I/O. Scenario tags exist only
 * in database payloads created by tests/demo tooling; normal operational jobs succeed.
 */
export class SimulatedNotificationProvider implements NotificationProvider {
  name = 'simulated' as const
  calls: string[] = []

  async deliver({ job, attemptNumber, dedupeKey }: DeliveryInput): Promise<DeliveryOutcome> {
    this.calls.push(dedupeKey)
    const scenario = job.payload.simulatedOutcome
    const id = `sim_${createHash('sha256').update(dedupeKey).digest('hex').slice(0, 16)}`
    if (scenario === 'delay') await pause(25)
    if (scenario === 'permanent-failure') return { kind: 'permanent', errorClass: 'permanent-provider-rejection' }
    if (scenario === 'retryable-failure') return { kind: 'retryable', errorClass: 'temporary-provider-failure' }
    if (scenario === 'retryable-then-success' && attemptNumber === 1) return { kind: 'retryable', errorClass: 'temporary-provider-failure' }
    if (scenario === 'ambiguous' || scenario === 'timeout') return { kind: 'ambiguous', errorClass: scenario === 'timeout' ? 'timeout' : 'uncertain-provider-response' }
    return { kind: 'success', providerMessageId: id }
  }
}

export const simulatedNotificationProvider = new SimulatedNotificationProvider()

/** Stage 3 has no approved real provider adapter: every environment uses the simulator. */
export function getNotificationProvider(): NotificationProvider {
  return simulatedNotificationProvider
}
