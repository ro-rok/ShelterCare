import { z } from 'zod'
import { seedDemoState } from './seed'
import type { DemoState } from './types'

export const DEMO_STORAGE_KEY = 'sheltercare.public-demo.v1'
export const DEMO_STORAGE_SCHEMA = 1
const MAX_SERIALIZED_BYTES = 1024 * 1024

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const role = z.enum(['admin', 'doctor', 'paravet'])
const iso = z.string().min(10).max(40)
const treatment = z.object({ id: z.string(), day: z.string(), notes: z.string().max(2000), actorRole: role, createdAt: iso })
const demoCase = z.object({
  id: z.string(), caseId: z.string(), version: z.number().int().min(0), caseType: z.enum(['abc', 'ipd-opd']),
  name: z.string().max(200), tokenNumber: z.string().max(200).optional(), age: z.number().min(0).max(40).optional(),
  gender: z.enum(['male', 'female']).optional(), identificationMark: z.string().max(300).optional(),
  admissionDate: z.string(), status: z.enum(['active', 'released', 'deceased']), archived: z.boolean(),
  transferStatus: z.enum(['none', 'moved-to-ipd', 'moved-from-abc']), successorId: z.string().optional(), predecessorId: z.string().optional(),
  severity: z.enum(['Low', 'Moderate', 'High']), generalCondition: z.array(z.string().max(80)).max(30),
  prescriptionImages: z.array(z.string()).max(20), photos: z.array(z.string()).max(20), bloodTestReports: z.array(z.string()).max(10), bloodTestRequired: z.boolean(),
  treatments: z.array(treatment).max(200), releasedAt: z.string().optional(), closureReason: z.string().max(500).optional(), createdAt: iso, updatedAt: iso,
})
const documentSchema = z.object({
  id: z.string(), caseId: z.string().optional(), recordId: z.string().optional(), field: z.enum(['photos', 'prescriptionImages', 'bloodTest.reports']),
  filename: z.string().max(200), kind: z.enum(['image', 'pdf']), state: z.enum(['available', 'detached']), uploadedBy: role,
  createdAt: iso, detachedAt: iso.optional(), detachedBy: role.optional(), detachReason: z.string().max(500).optional(),
})
const notificationSchema = z.object({
  id: z.string(), jobKey: z.string(), type: z.enum(['operational-alert', 'manual-notification']), category: z.enum(['high-severity', 'blood-test', 'manual']),
  caseId: z.string().optional(), recordId: z.string().optional(), status: z.enum(['pending', 'retryable', 'simulated', 'failed', 'cancelled', 'uncertain']),
  attempts: z.number().int().min(0).max(20), maxAttempts: z.number().int().min(1).max(10), nextAttemptAt: iso, recipient: z.string().max(200),
  scenario: z.enum(['success', 'retryable-then-success', 'retryable-failure', 'permanent-failure', 'ambiguous']), lastErrorClass: z.string().max(200).optional(),
  history: z.array(z.object({ at: iso, outcome: z.string().max(100), errorClass: z.string().max(200).optional() })).max(20),
  cancellationReason: z.string().max(500).optional(), createdAt: iso, updatedAt: iso,
})
const auditSchema = z.object({
  id: z.string(), recordId: z.string(), caseId: z.string().optional(), operation: z.string().max(100), actorRole: role,
  at: iso, reason: z.string().max(500).optional(), changes: z.record(z.string(), z.unknown()).optional(),
})
const stateSchema = z.object({
  schemaVersion: z.literal(1), role, cases: z.array(demoCase).max(100), documents: z.array(documentSchema).max(200),
  notifications: z.array(notificationSchema).max(200), audits: z.array(auditSchema).max(1000),
  sequence: z.number().int().min(0), notificationScenarioCursor: z.number().int().min(0), createdAt: iso, updatedAt: iso,
}).strict()

const envelopeSchema = z.object({ schemaVersion: z.number(), savedAt: z.string(), state: z.unknown() }).strict()

export type PersistenceMode = 'persistent' | 'temporary' | 'degraded' | 'corrupted'

export class DemoStore {
  state: DemoState
  mode: PersistenceMode = 'temporary'
  persistenceMessage = 'Browser persistence is unavailable; this is a temporary session.'

  constructor(private storage: StorageLike | null, private key = DEMO_STORAGE_KEY) {
    this.state = seedDemoState()
    this.load()
  }

  private available() {
    if (!this.storage) return false
    try {
      const probe = `${this.key}.probe`
      this.storage.setItem(probe, '1')
      this.storage.removeItem(probe)
      return true
    } catch {
      return false
    }
  }

  load() {
    if (!this.storage || !this.available()) {
      this.mode = 'temporary'
      return
    }
    const raw = this.storage.getItem(this.key)
    if (!raw) {
      this.persist(seedDemoState())
      return
    }
    try {
      if (new Blob([raw]).size > MAX_SERIALIZED_BYTES) throw new Error('stored demo data exceeds the 1 MB browser-storage safety limit')
      const envelope = envelopeSchema.parse(JSON.parse(raw))
      if (envelope.schemaVersion !== DEMO_STORAGE_SCHEMA) throw new Error(`unsupported schema ${envelope.schemaVersion}`)
      this.state = stateSchema.parse(envelope.state) as DemoState
      this.mode = 'persistent'
      this.persistenceMessage = 'Demo changes persist only in this browser.'
    } catch (error) {
      // Corrupt local data is untrusted and is never imported into the live session.
      try {
        this.storage.setItem(`${this.key}.corrupted`, raw.slice(0, MAX_SERIALIZED_BYTES))
        this.storage.removeItem(this.key)
      } catch { /* the visible corrupted state is still safe when quarantine itself cannot be written */ }
      this.state = seedDemoState()
      this.mode = 'corrupted'
      const detail = (error instanceof Error ? error.message : 'unknown validation failure').slice(0, 500)
      this.persistenceMessage = `Stored demo data was malformed or incompatible (${detail}) and was quarantined. Reset to use persistence again.`
    }
  }

  private persist(next: DemoState) {
    const validated = stateSchema.safeParse(next)
    if (!validated.success) throw new Error('The demo operation would exceed browser-local schema or storage safety limits')
    const safeState = validated.data as DemoState
    this.state = safeState
    if (!this.storage || this.mode === 'corrupted' || !this.available()) {
      if (this.mode !== 'corrupted') this.mode = 'temporary'
      return
    }
    try {
      const serialized = JSON.stringify({ schemaVersion: DEMO_STORAGE_SCHEMA, savedAt: new Date().toISOString(), state: safeState })
      if (new Blob([serialized]).size > MAX_SERIALIZED_BYTES) throw new Error('demo data exceeds the 1 MB browser-storage safety limit')
      this.storage.setItem(this.key, serialized)
      this.mode = 'persistent'
      this.persistenceMessage = 'Demo changes persist only in this browser. Other tabs use last-write-wins synchronization.'
    } catch (error) {
      this.mode = 'degraded'
      this.persistenceMessage = `Could not persist the latest demo change (${error instanceof Error ? error.message : 'storage error'}). The current tab remains usable as a temporary session.`
    }
  }

  update(mutator: (state: DemoState) => DemoState) {
    this.persist(mutator(this.state))
    return this.state
  }

  replaceExternal(next: DemoState) {
    // A storage event already contains a validated envelope in normal use, but validate again:
    // browser-local data is untrusted even when it came from another tab.
    const parsed = stateSchema.safeParse(next)
    if (parsed.success) this.state = parsed.data as DemoState
  }

  reset() {
    try {
      this.storage?.removeItem(this.key)
      this.storage?.removeItem(`${this.key}.corrupted`)
    } catch { /* explicit reset remains possible in memory */ }
    this.mode = 'temporary'
    this.persist(seedDemoState())
    if (this.mode === 'temporary') this.persistenceMessage = 'Demo reset. Browser persistence is unavailable, so this is a temporary session.'
    return this.state
  }
}

export function validateDemoState(value: unknown): DemoState | null {
  const parsed = stateSchema.safeParse(value)
  return parsed.success ? parsed.data as DemoState : null
}
