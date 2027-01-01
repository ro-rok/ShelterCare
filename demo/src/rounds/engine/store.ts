// The demo's records live in this browser only: versioned, validated, size-bounded and resettable.
import { z } from 'zod'
import { today } from '../../../../components/rounds/model/rules'
import { seed } from './seed'
import type { State, WriteFault } from './types'

export const DEMO_STORAGE_KEY = 'sheltercare.public-demo.v1'
const CAP = 1_048_576
export type StorageMode = 'persistent' | 'temporary' | 'degraded' | 'corrupted'
export interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }

const short = z.string().max(500), text = z.string().max(4000)
const entry = z.looseObject({ key: short, date: z.string().max(10).nullable(), text, enteredBy: short, revision: z.number().int() })
const media = z.looseObject({ value: z.string().regex(/^(doc:[a-f0-9]{32}|legacy:[a-z0-9-]+)$/), field: short })
const record = z.looseObject({
  id: short, caseId: short, version: z.number().int().min(0), caseType: z.enum(['abc', 'ipd-opd']), name: short, status: z.enum(['active', 'released', 'deceased']), transferStatus: z.enum(['none', 'moved-to-ipd', 'moved-from-abc']),
  severity: z.enum(['Low', 'Moderate', 'High']), admissionDate: z.string().regex(/^\d{4}-\d\d-\d\d$/), generalCondition: z.array(short).max(30), treatments: z.array(entry).max(400), media: z.array(media).max(60), closureHistory: z.array(z.looseObject({})).max(20),
})
const stateSchema = z.strictObject({
  schema: z.literal(2), seededOn: z.string().max(10), seq: z.number().int().min(0),
  cases: z.array(record).min(1).max(100), docs: z.array(z.looseObject({ ref: short, name: short, state: short, data: z.string().max(90_000).optional() })).max(200),
  staff: z.array(z.looseObject({ id: short, name: short, email: short, role: z.enum(['admin', 'doctor', 'paravet']) })).max(50),
  jobs: z.array(z.looseObject({ id: short, status: short })).max(200), audit: z.array(z.looseObject({ id: short, at: short })).max(1000), idem: z.record(z.string(), z.strictObject({ body: z.string().max(20_000), id: short })),
})

export class Store {
  state: State
  mode: StorageMode = 'persistent'
  latency = 380
  writeFault: WriteFault = 'none'
  actorId: string | null = null
  tick = 0
  private listeners = new Set<() => void>()
  constructor(private storage: StorageLike | null, readonly key = DEMO_STORAGE_KEY) { this.state = this.load() }
  private load(): State {
    let raw: string | null
    try { if (!this.storage) throw new Error('no storage'); raw = this.storage.getItem(this.key) } catch { this.mode = 'temporary'; return seed() }
    this.mode = 'persistent'
    if (!raw) return seed()
    try {
      if (raw.length > CAP) throw new Error('too large')
      const parsed = JSON.parse(raw)
      // Data from an earlier version of the demo, or from another day, is simply replaced.
      if (parsed?.schema !== 2) { if (typeof parsed?.schemaVersion === 'number' && parsed.schemaVersion === 1) return seed(); throw new Error('unknown shape') }
      const state = stateSchema.parse(parsed) as unknown as State
      return state.seededOn === today() ? state : seed()
    } catch {
      // Untrusted local data is set aside and never mixed into the session.
      try { this.storage!.setItem(this.key + '.corrupted', raw.slice(0, CAP)); this.storage!.removeItem(this.key) } catch { /* storage unavailable */ }
      this.mode = 'corrupted'
      return seed()
    }
  }
  /** Reads the stored copy again, after another tab changed it. */
  reload() { this.state = this.load(); this.emit() }
  /** The guided demo arranges what the next write will meet. */
  arrange(fault: WriteFault) { this.writeFault = fault }
  /** Applies a change to a copy, so a throw leaves the records untouched. */
  commit<T>(fn: (s: State) => T): T {
    const next = structuredClone(this.state), out = fn(next)
    this.state = next
    this.save()
    this.emit()
    return out
  }
  private save() {
    const raw = JSON.stringify(this.state)
    if (!this.storage) { this.mode = 'temporary'; return }
    if (raw.length > CAP || !stateSchema.safeParse(this.state).success) { this.mode = 'degraded'; return }
    try { this.storage.setItem(this.key, raw); this.mode = 'persistent' } catch { this.mode = 'degraded' }
  }
  reset() {
    this.state = seed(); this.writeFault = 'none'; this.mode = this.storage ? 'persistent' : 'temporary'
    try { this.storage?.removeItem(this.key); this.storage?.removeItem(this.key + '.corrupted') } catch { this.mode = 'temporary' }
    this.emit()
  }
  /** Simulates being this account. */
  be(id: string | null) { this.actorId = id; this.emit() }
  emit = () => { this.tick++; this.listeners.forEach(l => l()) }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
}
