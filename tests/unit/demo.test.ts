import { describe, expect, it } from 'vitest'
import {
  addDemoTreatment, admitDemoCase, attachDemoDocument, cancelDemoNotification, closeDemoCase, correctDemoDemographics,
  detachDemoDocument, requeueDemoNotification, reopenDemoCase, runDemoScheduler, runDemoWorker,
  switchDemoRole, transferDemoCase, DemoRuleError,
} from '../../demo/src/demo/actions'
import { seedDemoState } from '../../demo/src/demo/seed'
import { DEMO_STORAGE_KEY, DemoStore } from '../../demo/src/demo/storage'
import type { DemoState } from '../../demo/src/demo/types'

class MemoryStorage {
  data = new Map<string, string>()
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string, value: string) { this.data.set(key, value) }
  removeItem(key: string) { this.data.delete(key) }
}

class QuotaStorage extends MemoryStorage {
  override setItem(key: string, value: string): void {
    if (key !== `${DEMO_STORAGE_KEY}.probe`) throw new Error('QuotaExceededError')
    super.setItem(key, value)
  }
}

const highAdmission = { caseType: 'ipd-opd' as const, name: 'Synthetic High', conditions: ['CKD'] }

describe('browser-local demo store', () => {
  it('seeds on first visit and persists actions across a reload', () => {
    const backing = new MemoryStorage()
    const first = new DemoStore(backing)
    expect(first.mode).toBe('persistent')
    expect(first.state.cases.length).toBeGreaterThanOrEqual(3)
    first.update(state => addDemoTreatment(state, state.cases[0].id, 'synthetic persistent observation'))
    const second = new DemoStore(backing)
    expect(second.state.cases[0].treatments.some(treatment => treatment.notes.includes('persistent'))).toBe(true)
  })

  it('quarantines malformed and incompatible storage instead of trusting or merging it', () => {
    const backing = new MemoryStorage()
    backing.setItem(DEMO_STORAGE_KEY, '{"schemaVersion":99,"savedAt":"x","state":{}}')
    const corrupted = new DemoStore(backing)
    expect(corrupted.mode).toBe('corrupted')
    expect(backing.getItem(DEMO_STORAGE_KEY)).toBeNull()
    expect(backing.getItem(`${DEMO_STORAGE_KEY}.corrupted`)).toContain('"schemaVersion":99')
    corrupted.reset()
    expect(backing.getItem(`${DEMO_STORAGE_KEY}.corrupted`)).toBeNull()
    expect(corrupted.mode).toBe('persistent')
    expect(new DemoStore(backing).mode).toBe('persistent')
  })

  it('refuses growth beyond the versioned browser-storage schema instead of corrupting the next visit', () => {
    const backing = new MemoryStorage()
    const store = new DemoStore(backing)
    while (store.state.cases.length < 100) {
      store.update(state => admitDemoCase(state, { caseType: 'ipd-opd', name: `Synthetic ${store.state.cases.length}`, conditions: [] }))
    }
    expect(() => store.update(state => admitDemoCase(state, { caseType: 'ipd-opd', name: 'Synthetic overflow', conditions: [] }))).toThrow(/safety limits/)
    expect(store.state.cases).toHaveLength(100)
    const reloaded = new DemoStore(backing)
    expect(reloaded.mode).toBe('persistent')
    expect(reloaded.state.cases).toHaveLength(100)
  })

  it('surfaces quota failure as a degraded temporary session', () => {
    const store = new DemoStore(new QuotaStorage())
    expect(['temporary', 'degraded']).toContain(store.mode)
    store.update(state => switchDemoRole(state, 'doctor'))
    expect(store.mode).toBe('degraded')
    expect(store.persistenceMessage).toContain('Could not persist')
  })
})

describe('demo workflow and role simulation', () => {
  it('enforces the simulated role boundary', () => {
    let state: DemoState = new DemoStore(new MemoryStorage()).state
    state = switchDemoRole(state, 'paravet')
    expect(() => transferDemoCase(state, state.cases[0].id)).toThrow(DemoRuleError)
    expect(() => reopenDemoCase(state, state.cases[2].id, 'synthetic reopen reason')).toThrow(DemoRuleError)
    state = switchDemoRole(state, 'admin')
    expect(canReopen(state)).toBe(true)
  })

  it('supports admission, correction, treatment, transfer, release, reopen and audit inspection', () => {
    let state = new DemoStore(new MemoryStorage()).state
    state = switchDemoRole(state, 'doctor')
    state = admitDemoCase(state, highAdmission)
    const admitted = state.cases[0]
    expect(admitted.severity).toBe('High')
    state = correctDemoDemographics(state, admitted.id, { name: 'Synthetic Corrected', age: 4 }, 'synthetic wrong age')
    state = addDemoTreatment(state, admitted.id, 'synthetic treatment observation')
    expect(state.cases[0].treatments[0].notes).toContain('treatment')
    state = closeDemoCase(state, admitted.id, 'synthetic recovery release')
    expect(state.cases[0].status).toBe('released')
    state = switchDemoRole(state, 'admin')
    state = reopenDemoCase(state, admitted.id, 'synthetic reopen review')
    expect(state.cases[0].status).toBe('active')
    expect(state.audits.map(entry => entry.operation)).toEqual(expect.arrayContaining(['case.admit', 'case.correct-demographics', 'treatment.record', 'case.release', 'case.reopen']))
  })

  it('restricts synthetic clinical PDF association to doctor and administrator roles', () => {
    const paravet = seedDemoState()
    expect(() => attachDemoDocument(paravet, 'case-ipd-1', 'bloodTest.reports')).toThrow(DemoRuleError)
    const doctor = { ...seedDemoState(), role: 'doctor' as const }
    const next = attachDemoDocument(doctor, 'case-ipd-1', 'bloodTest.reports')
    const report = next.documents.find(item => item.field === 'bloodTest.reports')
    expect(report?.kind).toBe('pdf')
    expect(next.cases.find(item => item.id === 'case-ipd-1')?.bloodTestReports).toContain(report?.id)
  })

  it('enforces bounded synthetic document counts', () => {
    let state = switchDemoRole(seedDemoState(), 'doctor')
    for (let index = 0; index < 10; index += 1) state = attachDemoDocument(state, 'case-ipd-1', 'bloodTest.reports')
    expect(() => attachDemoDocument(state, 'case-ipd-1', 'bloodTest.reports')).toThrow(/maximum 10/)
  })

  it('transfers ABC to a linked IPD episode and preserves document metadata on detach', () => {
    let state = new DemoStore(new MemoryStorage()).state
    state = switchDemoRole(state, 'doctor')
    const source = state.cases.find(item => item.caseType === 'abc')!
    state = transferDemoCase(state, source.id)
    const moved = state.cases.find(item => item.id === source.id)!
    const successor = state.cases.find(item => item.id === moved.successorId)!
    expect(successor.caseType).toBe('ipd-opd')
    expect(successor.caseId).toBe(source.caseId)
    expect(state.audits.map(entry => entry.operation)).toEqual(expect.arrayContaining(['case.transfer-out', 'case.transfer-in']))

    const documentId = successor.photos[0]
    state = detachDemoDocument(state, documentId, 'synthetic wrong animal')
    const document = state.documents.find(item => item.id === documentId)!
    expect(document).toMatchObject({ state: 'detached', detachReason: 'synthetic wrong animal' })
    expect(state.cases.filter(item => item.caseId === source.caseId).every(item => !item.photos.includes(documentId))).toBe(true)
  })
})

describe('demo notification lifecycle', () => {
  it('schedules deterministic jobs once and simulates success and retry', () => {
    let state = new DemoStore(new MemoryStorage()).state
    state = runDemoScheduler(state)
    expect(state.notifications.length).toBe(2) // seeded high-severity case also requires blood tests
    state = runDemoScheduler(state)
    expect(state.notifications.length).toBe(2)
    state = runDemoWorker(state)
    expect(state.notifications.map(job => job.status).sort()).toEqual(['retryable', 'simulated'])
    state = {
      ...state,
      notifications: state.notifications.map(job => job.status === 'retryable' ? { ...job, nextAttemptAt: new Date(0).toISOString() } : job),
    }
    state = runDemoWorker(state)
    expect(state.notifications.find(job => job.scenario === 'retryable-then-success')).toMatchObject({ status: 'simulated', attempts: 2 })
  })

  it('demonstrates permanent failure, uncertainty, cancellation and administrative requeue', () => {
    let state = new DemoStore(new MemoryStorage()).state
    state = switchDemoRole(state, 'doctor')
    state = admitDemoCase(state, { ...highAdmission, name: 'Synthetic Two' })
    state = admitDemoCase(state, { ...highAdmission, name: 'Synthetic Three' })
    state = runDemoScheduler(state)
    state = runDemoWorker(state)
    expect(state.notifications.some(job => job.status === 'failed' && job.lastErrorClass === 'permanent-provider-rejection')).toBe(true)
    expect(state.notifications.some(job => job.status === 'uncertain')).toBe(true)

    state = switchDemoRole(state, 'admin')
    const uncertain = state.notifications.find(job => job.status === 'uncertain')!
    state = cancelDemoNotification(state, uncertain.id, 'synthetic operator cancellation')
    expect(state.notifications.find(job => job.id === uncertain.id)).toMatchObject({ status: 'cancelled', cancellationReason: 'synthetic operator cancellation' })
    const failed = state.notifications.find(job => job.status === 'failed')!
    state = requeueDemoNotification(state, failed.id, 'synthetic operator retry')
    expect(state.notifications.find(job => job.id === failed.id)).toMatchObject({ status: 'pending' })
  })
})

function canReopen(state: DemoState) {
  try {
    reopenDemoCase(state, state.cases[2].id, 'synthetic reopen reason')
    return true
  } catch {
    return false
  }
}
