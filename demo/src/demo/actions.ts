import { canDemo } from './policy'
import type { DemoAudit, DemoCase, DemoDocument, DemoNotification, DemoRole, DemoState } from './types'
import { computeSeverity } from '../../../utils/severity'

export class DemoRuleError extends Error {
  constructor(message: string, readonly code = 'DEMO_RULE') {
    super(message)
  }
}

const now = () => new Date().toISOString()
const today = () => new Date().toISOString().slice(0, 10)
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function nextId(state: DemoState, prefix: string) {
  state.sequence += 1
  return `${prefix}-${state.sequence}`
}

function audit(state: DemoState, entry: Omit<DemoAudit, 'id' | 'at'>) {
  state.audits.unshift({ ...entry, id: nextId(state, 'audit'), at: now() })
  state.audits = state.audits.slice(0, 1000)
}

function touch(state: DemoState) {
  state.updatedAt = now()
  return state
}

function mutate(state: DemoState, change: (draft: DemoState) => void): DemoState {
  const draft = clone(state)
  change(draft)
  return touch(draft)
}

function findCase(state: DemoState, id: string) {
  const item = state.cases.find(entry => entry.id === id)
  if (!item) throw new DemoRuleError('Case not found', 'NOT_FOUND')
  return item
}

function requireRole(state: DemoState, action: Parameters<typeof canDemo>[1]) {
  if (!canDemo(state.role, action)) throw new DemoRuleError(`The simulated ${state.role} role cannot perform this action`, 'FORBIDDEN')
}

function requireOpen(item: DemoCase) {
  if (item.archived || item.status !== 'active' || item.transferStatus === 'moved-to-ipd') {
    throw new DemoRuleError('This case is closed, archived or already transferred', 'CASE_LOCKED')
  }
}

export function switchDemoRole(state: DemoState, role: DemoRole) {
  return mutate(state, draft => { draft.role = role })
}

export function admitDemoCase(state: DemoState, input: {
  caseType: 'abc' | 'ipd-opd'; name: string; tokenNumber?: string; age?: number; gender?: 'male' | 'female'; identificationMark?: string; conditions: string[]
}) {
  requireRole(state, 'admit')
  if (!input.name.trim() && !input.tokenNumber?.trim()) throw new DemoRuleError('A synthetic name or token is required')
  return mutate(state, draft => {
    const id = nextId(draft, 'case')
    const at = now()
    const item: DemoCase = {
      id, caseId: `logical-${id}`, version: 0, caseType: input.caseType,
      name: input.name.trim() || input.tokenNumber!.trim(), tokenNumber: input.tokenNumber?.trim() || undefined,
      age: input.age, gender: input.gender, identificationMark: input.identificationMark?.trim() || undefined,
      admissionDate: today(), status: 'active', archived: false, transferStatus: 'none',
      severity: computeSeverity(input.conditions), generalCondition: input.conditions,
      photos: [], prescriptionImages: [], bloodTestReports: [], bloodTestRequired: input.conditions.some(item => item.toLowerCase() === 'ckd'),
      treatments: [], createdAt: at, updatedAt: at,
    }
    draft.cases.unshift(item)
    audit(draft, { recordId: id, caseId: item.caseId, operation: 'case.admit', actorRole: draft.role, changes: { caseType: input.caseType, severity: item.severity } })
  })
}

export function correctDemoDemographics(state: DemoState, id: string, patch: { name?: string; age?: number; gender?: 'male' | 'female'; identificationMark?: string }, reason: string) {
  requireRole(state, 'correct-demographics')
  if (reason.trim().length < 5) throw new DemoRuleError('A correction reason of at least five characters is required')
  return mutate(state, draft => {
    const item = findCase(draft, id)
    requireOpen(item)
    const before = { name: item.name, age: item.age, gender: item.gender, identificationMark: item.identificationMark }
    Object.assign(item, Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)))
    item.version += 1
    item.updatedAt = now()
    audit(draft, { recordId: id, caseId: item.caseId, operation: 'case.correct-demographics', actorRole: draft.role, reason, changes: { before, after: patch } })
  })
}

export function addDemoTreatment(state: DemoState, id: string, notes: string) {
  requireRole(state, 'treatment')
  if (notes.trim().length < 3) throw new DemoRuleError('Treatment notes are required')
  return mutate(state, draft => {
    const item = findCase(draft, id)
    requireOpen(item)
    const treatment = { id: nextId(draft, 'treatment'), day: today(), notes: notes.trim(), actorRole: draft.role, createdAt: now() }
    item.treatments.unshift(treatment)
    item.version += 1
    item.updatedAt = now()
    audit(draft, { recordId: id, caseId: item.caseId, operation: 'treatment.record', actorRole: draft.role, changes: { day: treatment.day } })
  })
}

export function transferDemoCase(state: DemoState, id: string) {
  requireRole(state, 'transfer')
  return mutate(state, draft => {
    const source = findCase(draft, id)
    requireOpen(source)
    if (source.caseType !== 'abc') throw new DemoRuleError('Only ABC cases transfer to IPD in this demonstration')
    const successorId = nextId(draft, 'case')
    const at = now()
    const successor: DemoCase = {
      ...clone(source), id: successorId, caseType: 'ipd-opd', transferStatus: 'moved-from-abc', predecessorId: source.id,
      successorId: undefined, version: 0, createdAt: at, updatedAt: at,
    }
    source.transferStatus = 'moved-to-ipd'
    source.successorId = successorId
    source.version += 1
    source.updatedAt = at
    draft.cases.unshift(successor)
    audit(draft, { recordId: source.id, caseId: source.caseId, operation: 'case.transfer-out', actorRole: draft.role, changes: { successorId } })
    audit(draft, { recordId: successorId, caseId: source.caseId, operation: 'case.transfer-in', actorRole: draft.role, changes: { predecessorId: source.id } })
  })
}

export function closeDemoCase(state: DemoState, id: string, reason: string) {
  requireRole(state, 'close')
  if (reason.trim().length < 5) throw new DemoRuleError('A release reason of at least five characters is required')
  return mutate(state, draft => {
    const item = findCase(draft, id)
    requireOpen(item)
    item.status = 'released'
    item.releasedAt = today()
    item.closureReason = reason.trim()
    item.version += 1
    item.updatedAt = now()
    audit(draft, { recordId: id, caseId: item.caseId, operation: 'case.release', actorRole: draft.role, reason })
  })
}

export function reopenDemoCase(state: DemoState, id: string, reason: string) {
  requireRole(state, 'reopen')
  if (reason.trim().length < 5) throw new DemoRuleError('A reopen reason of at least five characters is required')
  return mutate(state, draft => {
    const item = findCase(draft, id)
    if (item.status === 'active' || item.archived) throw new DemoRuleError('Only a closed, unarchived case can be reopened')
    item.status = 'active'
    item.releasedAt = undefined
    item.version += 1
    item.updatedAt = now()
    audit(draft, { recordId: id, caseId: item.caseId, operation: 'case.reopen', actorRole: draft.role, reason })
  })
}

export function attachDemoDocument(state: DemoState, id: string, field: DemoDocument['field']) {
  requireRole(state, 'attach-document')
  if (field === 'bloodTest.reports' && state.role === 'paravet') throw new DemoRuleError('The simulated paravet role cannot attach clinical PDF documents', 'FORBIDDEN')
  return mutate(state, draft => {
    const item = findCase(draft, id)
    requireOpen(item)
    const limits = { photos: 20, prescriptionImages: 20, 'bloodTest.reports': 10 } as const
    const existing = field === 'photos' ? item.photos : field === 'prescriptionImages' ? item.prescriptionImages : item.bloodTestReports
    if (existing.length >= limits[field]) throw new DemoRuleError(`The simulated case already has the maximum ${limits[field]} documents for this category`, 'DOCUMENT_LIMIT')
    const documentId = nextId(draft, 'doc')
    const at = now()
    const document: DemoDocument = {
      id: documentId, caseId: item.caseId, recordId: item.id, field,
      filename: `synthetic-${field.replace(/\W+/g, '-')}-${documentId}.${field === 'bloodTest.reports' ? 'pdf' : 'svg'}`,
      kind: field === 'bloodTest.reports' ? 'pdf' : 'image', state: 'available', uploadedBy: draft.role, createdAt: at,
    }
    draft.documents.unshift(document)
    if (field === 'photos') item.photos.push(documentId)
    else if (field === 'prescriptionImages') item.prescriptionImages.push(documentId)
    else item.bloodTestReports.push(documentId)
    item.version += 1
    item.updatedAt = at
    audit(draft, { recordId: documentId, caseId: item.caseId, operation: 'document.attach', actorRole: draft.role, changes: { recordId: item.id, field } })
  })
}

export function detachDemoDocument(state: DemoState, documentId: string, reason: string) {
  requireRole(state, 'detach-document')
  if (reason.trim().length < 5) throw new DemoRuleError('A detachment reason of at least five characters is required')
  return mutate(state, draft => {
    const document = draft.documents.find(item => item.id === documentId)
    if (!document || document.state !== 'available') throw new DemoRuleError('Document not found or already detached', 'NOT_FOUND')
    document.state = 'detached'
    document.detachedAt = now()
    document.detachedBy = draft.role
    document.detachReason = reason.trim()
    for (const item of draft.cases.filter(entry => entry.caseId === document.caseId)) {
      item.photos = item.photos.filter(value => value !== documentId)
      item.prescriptionImages = item.prescriptionImages.filter(value => value !== documentId)
      item.bloodTestReports = item.bloodTestReports.filter(value => value !== documentId)
      item.version += 1
      item.updatedAt = now()
    }
    audit(draft, { recordId: documentId, caseId: document.caseId, operation: 'document.detach', actorRole: draft.role, reason })
  })
}

const scenarios: DemoNotification['scenario'][] = ['success', 'retryable-then-success', 'permanent-failure', 'ambiguous', 'retryable-failure']

function createNotification(draft: DemoState, input: Pick<DemoNotification, 'type' | 'category' | 'caseId' | 'recordId' | 'jobKey'>) {
  const id = nextId(draft, 'notification')
  const at = now()
  const scenario = scenarios[draft.notificationScenarioCursor % scenarios.length]
  draft.notificationScenarioCursor += 1
  draft.notifications.unshift({
    ...input, id, status: 'pending', attempts: 0, maxAttempts: 3, nextAttemptAt: at,
    recipient: 'Synthetic administrator on-call', scenario, history: [], createdAt: at, updatedAt: at,
  })
}

/** Browser-local simulation of deterministic scheduling; no lease or real transaction guarantee is implied. */
export function runDemoScheduler(state: DemoState) {
  return mutate(state, draft => {
    const day = today()
    for (const item of draft.cases.filter(entry => entry.status === 'active' && entry.transferStatus !== 'moved-to-ipd' && !entry.archived)) {
      const categories: Array<DemoNotification['category']> = []
      if (item.severity === 'High') categories.push('high-severity')
      if (item.bloodTestRequired) categories.push('blood-test')
      for (const category of categories) {
        const jobKey = `operational:${category}:${item.caseId}:${day}`
        if (!draft.notifications.some(job => job.jobKey === jobKey)) {
          createNotification(draft, { type: 'operational-alert', category, caseId: item.caseId, recordId: item.id, jobKey })
        }
      }
    }
  })
}

export function runDemoWorker(state: DemoState) {
  return mutate(state, draft => {
    const at = now()
    for (const job of draft.notifications.filter(entry => ['pending', 'retryable'].includes(entry.status) && entry.nextAttemptAt <= at).slice(0, 10)) {
      if (job.caseId) {
        const item = draft.cases.find(entry => entry.caseId === job.caseId && entry.status === 'active' && entry.transferStatus !== 'moved-to-ipd' && !entry.archived)
        const resolved = item && (job.category !== 'high-severity' || item.severity === 'High') && (job.category !== 'blood-test' || item.bloodTestRequired)
        if (!item || !resolved) {
          job.status = 'cancelled'
          job.cancellationReason = 'Case became ineligible before simulated execution'
          job.updatedAt = now()
          job.history.push({ at: now(), outcome: 'ineligible', errorClass: item ? 'condition-resolved' : 'case-ineligible' })
          job.history = job.history.slice(-20)
          continue
        }
      }
      job.attempts += 1
      job.updatedAt = now()
      const push = (outcome: string, errorClass?: string) => {
        job.history.push({ at: now(), outcome, errorClass })
        job.history = job.history.slice(-20)
      }
      if (job.scenario === 'permanent-failure') {
        job.status = 'failed'; job.lastErrorClass = 'permanent-provider-rejection'; push('permanent', job.lastErrorClass)
      } else if (job.scenario === 'ambiguous') {
        job.status = 'uncertain'; job.lastErrorClass = 'uncertain-provider-response'; push('ambiguous', job.lastErrorClass)
      } else if (job.scenario === 'retryable-failure' || (job.scenario === 'retryable-then-success' && job.attempts === 1)) {
        if (job.attempts >= job.maxAttempts) {
          job.status = 'failed'; job.lastErrorClass = 'retry-exhausted'; push('retryable', job.lastErrorClass)
        } else {
          job.status = 'retryable'; job.lastErrorClass = 'temporary-provider-failure'
          job.nextAttemptAt = new Date(Date.now() + 5_000).toISOString(); push('retryable', job.lastErrorClass)
        }
      } else {
        job.status = 'simulated'; job.lastErrorClass = undefined; push('success')
      }
    }
  })
}

export function cancelDemoNotification(state: DemoState, id: string, reason: string) {
  requireRole(state, 'manage-notifications')
  if (reason.trim().length < 5) throw new DemoRuleError('A cancellation reason of at least five characters is required')
  return mutate(state, draft => {
    const job = draft.notifications.find(entry => entry.id === id)
    if (!job || !['pending', 'retryable', 'uncertain'].includes(job.status)) throw new DemoRuleError('This job cannot be cancelled in its current state')
    job.status = 'cancelled'
    job.cancellationReason = reason.trim()
    job.updatedAt = now()
    audit(draft, { recordId: id, caseId: job.caseId, operation: 'notification.cancel', actorRole: draft.role, reason })
  })
}

export function requeueDemoNotification(state: DemoState, id: string, reason: string) {
  requireRole(state, 'manage-notifications')
  if (reason.trim().length < 5) throw new DemoRuleError('A retry reason of at least five characters is required')
  return mutate(state, draft => {
    const job = draft.notifications.find(entry => entry.id === id)
    if (!job || !['failed', 'uncertain'].includes(job.status) || job.attempts >= job.maxAttempts) throw new DemoRuleError('This job cannot be retried in its current state')
    job.status = 'pending'
    job.nextAttemptAt = now()
    job.updatedAt = now()
    audit(draft, { recordId: id, caseId: job.caseId, operation: 'notification.requeue', actorRole: draft.role, reason })
  })
}
