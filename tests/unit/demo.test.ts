import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ApiError, type Api } from '@/components/rounds/model/api'
import { demoApi } from '../../demo/src/rounds/engine/api'
import { DEMO_PASSPHRASE, seed } from '../../demo/src/rounds/engine/seed'
import { DEMO_STORAGE_KEY, Store, type StorageLike } from '../../demo/src/rounds/engine/store'

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string, value: string) { this.data.set(key, value) }
  removeItem(key: string) { this.data.delete(key) }
}
class FullStorage extends MemoryStorage {
  override setItem() { throw new Error('QuotaExceededError') }
}

const fixtures = { image: { portrait: 'p', gps: 'g', prescription: 'r', report: 'x' }, pdf: 'f' }
function demo(role: 'paravet' | 'doctor' | 'admin' = 'paravet', storage: StorageLike | null = new MemoryStorage()) {
  const store = new Store(storage)
  store.latency = 0
  store.actorId = { paravet: 'u-asha', doctor: 'u-ira', admin: 'u-kabir' }[role]
  return { store, api: demoApi(store, fixtures) }
}
const code = (promise: Promise<unknown>) => promise.then(() => 'no error', (e: unknown) => (e instanceof ApiError ? e.code : String(e)))
const record = async (api: Api, id: string) => (await api.getCase(id)).record
const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'sample.png', { type: 'image/png' })

describe('browser-local demo store', () => {
  it('keeps changes across a reload and resets to the invented records', async () => {
    const backing = new MemoryStorage(), { store, api } = demo('paravet', backing)
    await api.recordTreatment('bruno', (await record(api, 'bruno')).version, 'Ate half a bowl.')
    expect(new Store(backing).state.cases.find(c => c.id === 'bruno')!.treatments.at(-1)!.text).toBe('Ate half a bowl.')
    store.reset()
    expect(backing.data.size).toBe(0)
    expect(store.state.cases.find(c => c.id === 'bruno')!.treatments.at(-1)!.text).not.toBe('Ate half a bowl.')
  })

  it('sets aside data it cannot trust instead of merging it', () => {
    for (const raw of ['not json', '{"schema":2,"cases":[]}', JSON.stringify({ ...seed(), extra: true })]) {
      const backing = new MemoryStorage()
      backing.setItem(DEMO_STORAGE_KEY, raw)
      const store = new Store(backing)
      expect(store.mode).toBe('corrupted')
      expect(backing.getItem(DEMO_STORAGE_KEY)).toBeNull()
      expect(backing.getItem(`${DEMO_STORAGE_KEY}.corrupted`)).toBe(raw)
      expect(store.state.cases.length).toBeGreaterThan(10)
    }
  })

  it('replaces records written on another day or by the earlier demo', () => {
    const backing = new MemoryStorage()
    for (const raw of [JSON.stringify({ ...seed(), seededOn: '2001-01-01', seq: 9999 }), '{"schemaVersion":1}']) {
      backing.setItem(DEMO_STORAGE_KEY, raw)
      const store = new Store(backing)
      expect(store.mode).toBe('persistent')
      expect(store.state.seq).toBe(1000)
    }
  })

  it('carries on in memory when the browser refuses to save', async () => {
    const full = demo('paravet', new FullStorage())
    await full.api.recordTreatment('bruno', (await record(full.api, 'bruno')).version, 'Kept in memory only.')
    expect(full.store.mode).toBe('degraded')
    expect((await record(full.api, 'bruno')).treatments.at(-1)!.text).toBe('Kept in memory only.')
    expect(demo('paravet', null).store.mode).toBe('temporary')
  })
})

describe('simulated roles and record rules', () => {
  it('signs in only with the demo passphrase', async () => {
    const { store, api } = demo()
    store.actorId = null
    expect(await code(api.login('paravet@example.test', 'wrong'))).toBe('INVALID_CREDENTIALS')
    expect(await api.session()).toBeNull()
    expect((await api.login('paravet@example.test', DEMO_PASSPHRASE)).role).toBe('paravet')
  })

  it('refuses what a role may not do', async () => {
    const paravet = demo('paravet').api
    for (const attempt of [paravet.listStaff(), paravet.listJobs(1), paravet.adminAudit(1), paravet.history('bruno', 1), paravet.archive('bruno', 0, 'duplicate record')]) {
      expect(await code(attempt)).toBe('FORBIDDEN')
    }
    const bruno = await record(paravet, 'bruno')
    expect(await code(paravet.updateCase('bruno', bruno.version, { severity: 'Low' }))).toBe('FIELD_FORBIDDEN')
    expect(await code(demo('doctor').api.listStaff())).toBe('FORBIDDEN')
  })

  it('never overwrites a record that moved on', async () => {
    const { api } = demo('doctor')
    const opened = (await record(api, 'bruno')).version
    await api.recordTreatment('bruno', opened, 'First note.')
    expect(await code(api.recordTreatment('bruno', opened, 'Second note.'))).toBe('VERSION_CONFLICT')
    expect((await record(api, 'bruno')).treatments.at(-1)!.text).toBe('First note.')
  })

  it('reports a lost response as unknown although the change was applied', async () => {
    const { store, api } = demo()
    const version = (await record(api, 'chikki')).version
    store.writeFault = 'no-response'
    expect(await code(api.recordTreatment('chikki', version, 'Came off the mat.'))).toBe('NO_RESPONSE')
    expect((await record(api, 'chikki')).treatments.at(-1)!.text).toBe('Came off the mat.')
  })

  it('admits once for one key, and keeps only a small sample photo', async () => {
    const { store, api } = demo('doctor')
    const input = { caseType: 'ipd-opd' as const, name: 'Synthetic High', generalCondition: ['CKD'] }
    const photos = [{ id: 'photo-1', key: 'photo-key-00000001', file: png() }]
    const first = await api.admit(input, photos, 'admission-key-00001')
    const again = await api.admit(input, photos, 'admission-key-00001')
    expect(first.replayed).toBe(false)
    expect(again).toMatchObject({ replayed: true, record: { id: first.record.id } })
    expect(first.record.severity).toBe('High')
    expect(store.state.docs.filter(d => d.name === 'sample.png')).toHaveLength(1)
    expect(await code(api.admit(input, [], 'admission-key-00002'))).toBe('VALIDATION_FAILED')
  })

  it('moves an ABC case to a linked IPD episode with its history, and corrects with a reason', async () => {
    const { api } = demo('doctor')
    const source = await record(api, 'abc-2041')
    const { successorId } = await api.transfer(source.id, source.version, 'Moderate', 'transfer-key-000001')
    const view = await api.getCase(successorId)
    expect(view.episodes.map(c => c.id)).toEqual(['abc-2041', successorId])
    expect(view.record.treatments).toHaveLength(source.treatments.length)
    expect((await record(api, 'abc-2041')).transferStatus).toBe('moved-to-ipd')

    const entry = view.record.treatments[0]!
    expect(await code(api.correctTreatment(successorId, view.record.version, { day: entry.date!, entryId: entry.entryId, text: 'Corrected.', reason: 'no' }))).toBe('VALIDATION_FAILED')
    await api.correctTreatment(successorId, view.record.version, { day: entry.date!, entryId: entry.entryId, text: 'Corrected.', reason: 'Wrong animal noted' })
    expect((await api.history(successorId, 1)).items.map(a => a.reason)).toContain('Wrong animal noted')
  })

  it('closes and reopens a case only with the typed confirmation', async () => {
    const { api } = demo('admin')
    await api.release('kaali', (await record(api, 'kaali')).version, {})
    const closed = await record(api, 'kaali')
    expect(closed.status).toBe('released')
    expect(await code(api.recordTreatment('kaali', closed.version, 'Late note.'))).toBe('RECORD_CLOSED')
    expect(await code(api.reopen('kaali', closed.version, 'Returned with a wound', 'yes'))).toBe('VALIDATION_FAILED')
    await api.reopen('kaali', closed.version, 'Returned with a wound', 'REOPEN')
    expect((await record(api, 'kaali')).status).toBe('active')
  })
})

describe('simulated documents and notifications', () => {
  it('keeps doctor documents from a paravet and detaches without deleting', async () => {
    const paravet = demo('paravet').api
    const pdf = new File(['%PDF-1.4'], 'report.pdf', { type: 'application/pdf' })
    expect(await code(paravet.upload('bruno', 'bloodTest.reports', pdf, 'upload-key-0000001'))).toBe('FIELD_FORBIDDEN')

    const { store, api } = demo('doctor')
    await api.upload('bruno', 'bloodTest.reports', pdf, 'upload-key-0000002')
    await api.upload('bruno', 'bloodTest.reports', pdf, 'upload-key-0000002')
    const added = store.state.docs.filter(d => d.name === 'report.pdf')
    expect(added).toHaveLength(1)
    await api.detach(added[0]!.ref, added[0]!.version, 'Attached to the wrong case', 'DETACH')
    expect(store.state.docs.find(d => d.ref === added[0]!.ref)!.state).toBe('detached')
    expect((await record(api, 'bruno')).media.map(m => m.value)).not.toContain(added[0]!.ref)
  })

  it('completes jobs as simulated only, and never claims delivery', async () => {
    const { store, api } = demo('admin')
    await api.queueJob('Kennel deep clean at 15:00', 'job-key-0000000001')
    await api.queueJob('Kennel deep clean at 15:00', 'job-key-0000000001')
    expect((await api.listJobs(1)).items.filter(j => j.status === 'pending')).toHaveLength(2)
    await api.runJobs!()
    expect(store.state.jobs.some(j => j.status === 'pending' || j.status === 'retryable')).toBe(false)
    expect(store.state.jobs.map(j => j.status)).not.toContain('sent')
    const failed = store.state.jobs.find(j => j.status === 'failed')!
    expect(await code(api.requeueJob(failed.id, 'Try once more'))).toBe('INVALID_STATE')
  })
})

describe('demo isolation', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []))

  it('imports no server code, production adapter or environment variable', () => {
    for (const file of files('demo/src')) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(/from '[^']*(?:lib\/client|lib\/services|lib\/auth|\/models\/|components\/rounds\/production|mongoose|next\/)[^']*'/)
      expect(source, file).not.toMatch(/process\.env|import\.meta\.env|fetch\(/)
    }
  })
})
