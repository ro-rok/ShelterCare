// The demo's stand-in for the server: the same interface as the working app, over invented records
// held in this browser. It checks roles and versions so the screens behave as they would for real.
import { ApiError, type Api, type StaffInput } from '../../../../components/rounds/model/api'
import { can, checkFile, DOC_LIMIT, display, editableFields, FIELD_LABEL, isOpen, OPERATION_LABEL, PERSONAL, severityFor, today, uploadFields, validateAdmit, validatePatch, type Permission } from '../../../../components/rounds/model/rules'
import type { Audit, Case, CaseQuery, Change, DocField, Staff } from '../../../../components/rounds/model/types'
import { DEMO_PASSPHRASE } from './seed'
import type { Store } from './store'
import type { DemoDoc, DemoJob, State } from './types'

export interface Fixtures { image: Record<DemoDoc['sample'], string>; pdf: string }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const invalid = (fields: Record<string, string>) => new ApiError(400, 'VALIDATION_FAILED', Object.values(fields)[0], { fields })
const state = (message: string) => new ApiError(409, 'INVALID_STATE', message)
const now = () => new Date().toISOString()
const RANK = { High: 3, Moderate: 2, Low: 1 }
const paged = <T,>(items: T[], page: number, pageSize: number) => {
  const pages = Math.max(1, Math.ceil(items.length / pageSize)), at = Math.min(pages, Math.max(1, page))
  return { items: items.slice((at - 1) * pageSize, at * pageSize), total: items.length, page: at, pages, pageSize }
}

export function demoApi(store: Store, fixtures: Fixtures): Api {
  const actor = (): Staff => {
    const a = store.state.staff.find(s => s.id === store.actorId)
    if (!a || a.disabled) throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has ended. Sign in again to continue.')
    return a
  }
  const need = (p: Permission) => { const a = actor(); if (!can(a.role, p)) throw new ApiError(403, 'FORBIDDEN', 'Your role does not allow this action.'); return a }
  async function read<T>(p: Permission, fn: (s: State) => T): Promise<T> {
    await wait(store.latency * 0.5)
    need(p)
    return structuredClone(fn(store.state))
  }
  const log = (s: State, a: Staff, operation: string, recordType: string, recordId: string, changes: Change[] = [], reason?: string, subject?: string) =>
    s.audit.push({ id: 'a' + ++s.seq, at: now(), actor: a.name, role: a.role, operation: OPERATION_LABEL[operation] ?? operation, recordType, recordId, subject, reason, changes: changes.map(c => (PERSONAL.includes(c.field) ? { field: c.field, redacted: true } : c)) })
  /** One write: permission, then any fault the guided demo asked for, then the change as a single step. */
  async function write<T>(p: Permission, caseId: string | null, fn: (s: State, a: Staff) => T): Promise<T> {
    await wait(store.latency)
    need(p)
    const fault = store.writeFault
    store.writeFault = 'none'
    if (fault === 'stale' && caseId) store.commit(s => {
      const c = s.cases.find(x => x.id === caseId), colleague = s.staff.find(u => u.role === 'admin')!
      if (!c) return
      const from = c.remarks || 'Not recorded'
      c.remarks = 'Checked by a colleague a moment ago.'; c.version++; c.updatedAt = now()
      log(s, colleague, 'case.update', 'case', c.id, [{ field: 'remarks', from, to: c.remarks }])
    })
    const out = structuredClone(store.commit(s => fn(s, actor())))
    if (fault === 'no-response') throw new ApiError(0, 'NO_RESPONSE', 'No answer came back, so this may or may not have been saved. Check the record before trying again.')
    return out
  }
  const find = (s: State, id: string) => { const c = s.cases.find(x => x.id === id); if (!c) throw new ApiError(404, 'NOT_FOUND', 'This case could not be found.'); return c }
  const target = (s: State, id: string, version: number) => {
    const c = find(s, id)
    if (c.version !== version) throw new ApiError(409, 'VERSION_CONFLICT', 'Someone else changed this record after you opened it. Nothing was saved.', { current: structuredClone(c) })
    return c
  }
  const open = (c: Case) => { if (!isOpen(c)) throw new ApiError(409, 'RECORD_CLOSED', 'This episode is closed and cannot be changed this way.') }
  const touch = (c: Case) => { c.version++; c.updatedAt = now(); return c }
  const reasoned = (r: string) => { if (r.trim().length < 5) throw invalid({ reason: 'Give a reason of at least 5 characters' }) }
  /** The same key with the same details returns the first result instead of acting twice. */
  const replay = (s: State, key: string, body: unknown) => {
    const hit = s.idem[key]
    if (hit && hit.body !== JSON.stringify(body)) throw state('This submission was already used with different details.')
    return hit?.id
  }
  const apply = (s: State, a: Staff, c: Case, patch: Partial<Case>, operation: string, reason?: string) => {
    const may = editableFields(a.role), extra = operation === 'case.correct' ? ['admissionDate', 'releaseDate', 'deceased'] : []
    const blocked = Object.keys(patch).filter(k => !may.includes(k) && !extra.includes(k) && k !== 'healthNotes')
    if (blocked.length) throw new ApiError(403, 'FIELD_FORBIDDEN', `Your role cannot change: ${blocked.map(b => FIELD_LABEL[b] ?? b).join(', ')}. Nothing was saved.`)
    const bad = validatePatch(patch)
    if (Object.keys(bad).length) throw invalid(bad)
    const before = structuredClone(c)
    Object.assign(c, patch)
    if (patch.generalCondition && !patch.severity) c.severity = severityFor(c.generalCondition)
    const changes = Object.keys(patch).filter(k => k !== 'healthNotes' && display(before, k) !== display(c, k)).map(k => ({ field: k, from: display(before, k), to: display(c, k) }))
    if (!changes.length && JSON.stringify(before.healthNotes) === JSON.stringify(c.healthNotes)) return c
    touch(c); log(s, a, operation, 'case', c.id, changes, reason)
    return c
  }
  const addDoc = (s: State, a: Staff, c: Case, field: DocField, file: File, data?: string) => {
    const ref = 'doc:' + Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    const doc: DemoDoc = { ref, field, name: file.name.slice(0, 200), mime: file.type, size: file.size, state: 'available', version: 1, uploadedBy: a.name, uploadedAt: now(), sample: file.type === 'application/pdf' ? 'report' : 'portrait', data }
    s.docs.push(doc)
    c.media.push({ value: ref, field, filename: doc.name, uploadedAt: doc.uploadedAt! })
  }
  /** Only very small images are kept. Anything larger is shown as a stand-in picture, so no big file persists. */
  const inline = async (file: File) => {
    if (file.size >= 60_000 || !file.type.startsWith('image/')) return ''
    let bytes = ''
    for (const b of new Uint8Array(await file.arrayBuffer())) bytes += String.fromCharCode(b)
    return `data:${file.type};base64,${btoa(bytes)}`
  }
  const job = (s: State, id: string) => { const j = s.jobs.find(x => x.id === id); if (!j) throw new ApiError(404, 'NOT_FOUND', 'This notification could not be found.'); return j }
  const account = (s: State, id: string) => { const u = s.staff.find(x => x.id === id); if (!u) throw new ApiError(404, 'NOT_FOUND', 'Account not found.'); return u }

  return {
    subscribe: store.subscribe,
    revision: () => store.tick,
    onSignedOut: () => () => {},
    async session() { await wait(60); const a = store.state.staff.find(s => s.id === store.actorId && !s.disabled); return a ? structuredClone(a) : null },
    async login(email, passphrase) {
      await wait(store.latency)
      const u = store.state.staff.find(x => x.email === email.trim().toLowerCase())
      if (!u || u.disabled || passphrase !== DEMO_PASSPHRASE) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
      store.actorId = u.id; store.emit()
      return structuredClone(u)
    },
    async logout() { store.actorId = null; store.emit() },

    listCases: (q: CaseQuery) => read('case:read', s => {
      const t = q.q?.trim().toLowerCase()
      const hit = s.cases.filter(c => !c.archivedAt && (!t || c.name.toLowerCase().includes(t) || c.pickupLocality?.toLowerCase().includes(t)) && (!q.caseType || c.caseType === q.caseType) &&
        (!q.status || (q.status === 'moved-to-ipd' ? c.transferStatus === 'moved-to-ipd' : c.status === q.status && c.transferStatus !== 'moved-to-ipd')) && (!q.severity || c.severity === q.severity) && (!q.condition || c.generalCondition.includes(q.condition)) &&
        (!q.vaccination || c.vaccination.known === (q.vaccination === 'known')) && (!q.from || c.admissionDate >= q.from) && (!q.to || c.admissionDate <= q.to))
      const sort = q.sort ?? 'createdAt', dir = (q.order ?? 'desc') === 'asc' ? 1 : -1
      hit.sort((a, b) => dir * (sort === 'severity' ? RANK[a.severity] - RANK[b.severity] : a[sort].localeCompare(b[sort])) || a.id.localeCompare(b.id))
      return paged(hit, q.page ?? 1, 12)
    }),
    worklist: () => read('case:read', s => s.cases.filter(isOpen)),
    getCase: id => read('case:read', s => {
      const record = find(s, id)
      return { record, episodes: s.cases.filter(c => c.caseId === record.caseId).sort((a, b) => a.admissionDate.localeCompare(b.admissionDate)) }
    }),
    history: (id, page) => read('audit:case', s => {
      const ids = new Set(s.cases.filter(c => c.caseId === find(s, id).caseId).map(c => c.id))
      return paged<Audit>(s.audit.filter(a => ids.has(a.recordId) && ['case', 'document'].includes(a.recordType)).sort((a, b) => b.at.localeCompare(a.at)), page, 30)
    }),

    async admit(input, photos, key, onStep) {
      const files: { file: File; data: string }[] = []
      for (const [i, p] of photos.entries()) { onStep?.(i, photos.length); await wait(store.latency / 2); files.push({ file: p.file, data: await inline(p.file) }) }
      onStep?.(photos.length, photos.length)
      return write('case:admit', null, (s, a) => {
        const seen = replay(s, key, input)
        if (seen) return { record: find(s, seen), replayed: true }
        const bad = validateAdmit(input, photos.length, a.role)
        if (Object.keys(bad).length) throw invalid(bad)
        const id = 'c' + ++s.seq, conditions = input.caseType === 'abc' ? ['ABC'] : input.generalCondition ?? []
        const record: Case = {
          health: {}, healthNotes: {}, vaccination: { known: false }, bloodTest: { required: false, tests: [] }, look: { coat: '#b58a5a', patch: '#f1ece2', ears: 'flop', mark: 'none' }, ...input,
          id, caseId: 'k-' + id, version: 0, name: input.caseType === 'abc' ? 'ABC-' + input.tokenNumber : input.name!.trim(), status: 'active', transferStatus: 'none', admissionDate: input.admissionDate || today(), generalCondition: conditions, severity: severityFor(conditions),
          treatments: [], media: [], closureHistory: [], admittedBy: { userId: a.id, name: a.name, role: a.role === 'paravet' ? 'paravet' : 'doctor' }, createdAt: now(), updatedAt: now(),
        }
        s.cases.push(record)
        for (const f of files) addDoc(s, a, record, 'photos', f.file, f.data || undefined)
        s.idem[key] = { body: JSON.stringify(input), id }
        log(s, a, 'case.admit', 'case', id)
        return { record, replayed: false }
      })
    },
    updateCase: (id, version, patch) => write('case:update', id, (s, a) => { const c = target(s, id, version); open(c); return apply(s, a, c, patch, 'case.update') }),
    correct: (id, version, reason, patch) => write('case:correct', id, (s, a) => { reasoned(reason); const c = target(s, id, version); if (c.archivedAt) throw state('Archived cases cannot be corrected.'); return apply(s, a, c, patch, 'case.correct', reason) }),
    recordTreatment: (id, version, value) => write('treatment:record', id, (s, a) => {
      const text = value.trim()
      if (!text) throw invalid({ text: 'Write what was observed or given today' })
      const c = target(s, id, version); open(c)
      const day = today(), old = c.treatments.find(t => t.date === day && !t.origin)
      if (old?.text === text) return c
      log(s, a, 'treatment.record', 'case', id, [{ field: 'treatment', from: old?.text, to: text }])
      if (old) Object.assign(old, { text, revision: old.revision + 1, enteredBy: a.name, enteredById: a.id, enteredAt: now() })
      else { const entryId = 'e' + ++s.seq; c.treatments.push({ key: entryId, entryId, date: day, text, enteredBy: a.name, enteredById: a.id, enteredAt: now(), revision: 1 }) }
      return touch(c)
    }),
    correctTreatment: (id, version, x) => write('case:correct', id, (s, a) => {
      reasoned(x.reason)
      if (!x.text.trim()) throw invalid({ text: 'Write the corrected entry' })
      const c = target(s, id, version)
      if (c.archivedAt) throw state('Archived cases cannot be corrected.')
      const matches = c.treatments.filter(t => (x.entryId ? t.entryId === x.entryId : t.date === x.day && !t.origin))
      if (matches.length > 1) throw new ApiError(409, 'AMBIGUOUS_ENTRY', 'More than one entry matches this day.')
      const hit = matches[0]
      log(s, a, 'treatment.correct', 'case', id, [{ field: 'treatment', from: hit?.text, to: x.text.trim() }], x.reason.trim())
      if (hit) Object.assign(hit, { text: x.text.trim(), revision: hit.revision + 1, correctedBy: a.name, correctedById: a.id, correctedAt: now() })
      else { const entryId = 'e' + ++s.seq; c.treatments.push({ key: entryId, entryId, date: x.day, text: x.text.trim(), enteredBy: a.name, enteredById: a.id, enteredAt: now(), revision: 1, lateEntry: true, correctedBy: a.name, correctedById: a.id, correctedAt: now() }) }
      return touch(c)
    }),
    transfer: (id, version, severity, key) => write('case:transfer', id, (s, a) => {
      const seen = replay(s, key, { id, severity })
      if (seen) return { successorId: seen }
      if (!severity) throw invalid({ severity: 'Choose the severity you assessed' })
      const c = target(s, id, version); open(c)
      if (c.caseType !== 'abc') throw state('Only ABC cases can move to IPD.')
      const next = 'c' + ++s.seq, day = today()
      s.cases.push({
        ...structuredClone(c), id: next, version: 0, caseType: 'ipd-opd', name: c.tokenNumber!, tokenNumber: undefined, transferStatus: 'moved-from-abc', transferLink: { id, day }, transferredFromKennel: c.kennelCluster, kennelCluster: undefined,
        reporter: { name: c.feederName, contact: c.feederContact, address: c.pickupLocality }, feederName: undefined, feederContact: undefined, admissionDate: day, severity, closureHistory: [], admittedBy: { userId: a.id, name: a.name, role: 'doctor' }, createdAt: now(), updatedAt: now(),
        treatments: c.treatments.map(t => ({ ...t, origin: t.origin ?? { recordId: id } })),
      })
      c.transferStatus = 'moved-to-ipd'; c.transferLink = { id: next, day }; touch(c)
      s.idem[key] = { body: JSON.stringify({ id, severity }), id: next }
      log(s, a, 'case.transfer-out', 'case', id, [{ field: 'status', from: 'Active', to: 'Moved to IPD' }])
      log(s, a, 'case.transfer-in', 'case', next, [{ field: 'severity', from: c.severity, to: severity }])
      return { successorId: next }
    }),
    release: (id, version, x) => write('case:close', id, (s, a) => {
      const c = target(s, id, version); open(c)
      const day = x.releaseDate || today()
      if (day > today()) throw invalid({ releaseDate: 'Release date cannot be in the future' })
      if (day < c.admissionDate) throw invalid({ releaseDate: 'Release date is before admission' })
      c.status = 'released'; c.releaseDate = day
      if (x.dropBackBy) c.dropBackBy = x.dropBackBy
      if (x.vaccinationDate) { c.vaccinationDate = x.vaccinationDate; c.vaccination = { ...c.vaccination, known: true } }
      log(s, a, 'case.release', 'case', id, [{ field: 'status', from: 'Active', to: 'Released' }]); touch(c)
    }),
    deceased: (id, version, cause) => write('case:close', id, (s, a) => {
      const c = target(s, id, version); open(c)
      if (!cause.trim()) throw invalid({ cause: 'Record the cause of death' })
      c.status = 'deceased'; c.deceased = { cause: cause.trim(), date: today() }
      log(s, a, 'case.deceased', 'case', id, [{ field: 'status', from: 'Active', to: 'Deceased' }]); touch(c)
    }),
    archive: (id, version, reason) => write('case:archive', id, (s, a) => {
      reasoned(reason)
      const c = target(s, id, version)
      if (c.archivedAt) throw state('This case is already archived.')
      c.archivedAt = now(); log(s, a, 'case.archive', 'case', id, [], reason.trim()); touch(c)
    }),
    reopen: (id, version, reason, confirmation) => write('case:reopen', id, (s, a) => {
      reasoned(reason)
      if (confirmation !== 'REOPEN') throw invalid({ confirmation: 'Type REOPEN to confirm' })
      const c = target(s, id, version)
      if (c.status === 'active' || c.archivedAt || c.transferStatus === 'moved-to-ipd') throw state('Only a released or deceased case that is not archived or transferred can be reopened.')
      const from = c.status === 'released' ? 'Released' : 'Deceased'
      c.closureHistory = [...c.closureHistory, { kind: from, at: now(), reopenedBy: a.name, reopenedReason: reason.trim() }]
      c.status = 'active'; delete c.releaseDate; delete c.deceased
      log(s, a, 'case.reopen', 'case', id, [{ field: 'status', from, to: 'Active' }], reason.trim()); touch(c)
    }),

    async upload(recordId, field, file, key) {
      const problem = checkFile(file, field)
      if (problem) throw invalid({ file: problem })
      const data = await inline(file)
      await write('media:upload', null, (s, a) => {
        if (s.idem[key]) return
        if (!uploadFields(a.role).includes(field)) throw new ApiError(403, 'FIELD_FORBIDDEN', 'Your role cannot add this kind of document.')
        const c = find(s, recordId)
        if (c.media.filter(m => m.field === field).length >= DOC_LIMIT[field]) throw new ApiError(409, 'DOCUMENT_LIMIT', 'This case already holds the maximum number of these documents.')
        addDoc(s, a, c, field, file, data || undefined)
        if (field === 'bloodTest.reports') c.bloodTest.lastReportDate = today()
        s.idem[key] = { body: field, id: recordId }
        touch(c); log(s, a, 'document.attach', 'document', recordId, [{ field: 'photos', to: file.name }])
      })
    },
    documentInfo: media => read('document:read', s => {
      const d = s.docs.find(x => x.ref === media.value)
      if (d) return { ref: d.ref, field: d.field, name: d.name, mime: d.mime, size: d.size, state: d.state, version: d.version, uploadedBy: d.uploadedBy, uploadedAt: d.uploadedAt }
      if (media.value.startsWith('doc:')) throw new ApiError(404, 'NOT_FOUND', 'This document could not be found.')
      return { ref: media.value, field: media.field, name: media.filename ?? '', mime: '', size: 0, state: 'available' as const, version: 0, uploadedBy: '', uploadedAt: null }
    }),
    contentUrl: ref => {
      const d = store.state.docs.find(x => x.ref === ref)
      return d ? d.data ?? (d.mime === 'application/pdf' ? fixtures.pdf : fixtures.image[d.sample]) : fixtures.image.portrait
    },
    detach: (ref, version, reason, confirmation) => write('document:detach', null, (s, a) => {
      reasoned(reason)
      if (confirmation !== 'DETACH') throw invalid({ confirmation: 'Type DETACH to confirm' })
      const d = s.docs.find(x => x.ref === ref)!
      if (d.version !== version) throw new ApiError(409, 'VERSION_CONFLICT', 'This document changed after you opened it.')
      d.state = 'detached'; d.version++
      for (const c of s.cases.filter(c => c.media.some(m => m.value === ref))) { c.media = c.media.filter(m => m.value !== ref); touch(c); log(s, a, 'document.detach', 'document', c.id, [{ field: 'photos', from: d.name, to: 'Detached' }], reason.trim()) }
    }),
    detachLegacy: (record, media, reason, confirmation) => write('document:detach', record.id, (s, a) => {
      reasoned(reason)
      if (confirmation !== 'DETACH') throw invalid({ confirmation: 'Type DETACH to confirm' })
      const c = target(s, record.id, record.version)
      c.media = c.media.filter(m => m.value !== media.value)
      log(s, a, 'document.detach-legacy', 'document', c.id, [{ field: 'photos', from: media.filename, to: 'Detached' }], reason.trim()); touch(c)
    }),

    listJobs: page => read('notification:manage', s => paged<DemoJob>([...s.jobs].reverse(), page, 20)),
    queueJob: (message, key) => write('notification:send', null, (s, a) => {
      if (replay(s, key, { message })) return
      if (!message.trim()) throw invalid({ message: 'Write the message to queue' })
      const id = 'job-' + ++s.seq
      s.jobs.push({ id, category: 'manual', recipients: s.staff.filter(u => u.role === 'admin' && u.notify && u.hasDestination && !u.disabled).map(u => u.name), status: 'pending', attempts: 0, maxAttempts: 3, createdAt: now(), nextAt: now() })
      s.idem[key] = { body: JSON.stringify({ message }), id }
      log(s, a, 'Notification queued', 'notification', id)
    }),
    // The demo's provider is deterministic: everything due is completed as "simulated". Nothing is delivered.
    runJobs: () => write('notification:manage', null, s => {
      let n = 0
      for (const j of s.jobs) if (j.status === 'pending' || j.status === 'retryable') { n++; j.attempts++; j.status = 'simulated'; delete j.nextAt; delete j.failure }
      return n
    }),
    cancelJob: (id, reason) => write('notification:manage', null, (s, a) => {
      reasoned(reason)
      const j = job(s, id)
      if (!['pending', 'retryable', 'uncertain'].includes(j.status)) throw state('This job can no longer be cancelled.')
      j.status = 'cancelled'; j.reason = reason.trim(); delete j.nextAt
      log(s, a, 'notification.cancel', 'notification', id, [], reason.trim())
    }),
    requeueJob: (id, reason) => write('notification:manage', null, (s, a) => {
      reasoned(reason)
      const j = job(s, id)
      if (!['failed', 'uncertain'].includes(j.status) || j.attempts >= j.maxAttempts) throw state('This job cannot be requeued.')
      j.status = 'pending'; j.reason = reason.trim(); j.nextAt = now(); delete j.failure
      log(s, a, 'notification.requeue', 'notification', id, [], reason.trim())
    }),

    listStaff: () => read('staff:manage', s => s.staff),
    createStaff: (x: StaffInput) => write('staff:manage', null, (s, a) => {
      const bad: Record<string, string> = {}, email = x.email.trim().toLowerCase()
      if (!x.name.trim()) bad.name = 'Enter a name'
      if (!/^\S+@\S+\.\S+$/.test(email)) bad.email = 'Enter a valid email address'
      else if (s.staff.some(u => u.email === email)) bad.email = 'Email already registered'
      if (x.password.length < 12) bad.password = 'Use at least 12 characters'
      if (Object.keys(bad).length) throw invalid(bad)
      // The demo keeps no passwords: only the shared demo passphrase signs anyone in.
      const u: Staff = { id: 'u' + ++s.seq, name: x.name.trim().slice(0, 100), email, role: x.designation, disabled: false, notify: false, hasDestination: false }
      s.staff.push(u); log(s, a, 'staff.create', 'staff', u.id, [{ field: 'designation', to: x.designation }], undefined, u.name)
    }),
    resetPassword: (id, password) => write('staff:manage', null, (s, a) => {
      if (password.length < 12) throw invalid({ password: 'Use at least 12 characters' })
      const u = account(s, id)
      log(s, a, 'staff.reset-password', 'staff', id, [], undefined, u.name)
    }),
    setAccess: (id, disabled, reason) => write('staff:manage', null, (s, a) => {
      reasoned(reason)
      if (id === a.id && disabled) throw state('You cannot revoke your own access.')
      const u = account(s, id)
      u.disabled = disabled
      log(s, a, disabled ? 'staff.revoke' : 'staff.restore', 'staff', id, [], reason.trim(), u.name)
    }),
    setNotification: (id, x) => write('staff:manage', null, (s, a) => {
      reasoned(x.reason)
      const u = account(s, id)
      u.notify = x.enabled
      // The number itself is discarded: the demo only remembers that one was given.
      if (x.destination) u.hasDestination = true
      log(s, a, 'staff.notification-settings', 'staff', id, [{ field: 'notificationsEnabled', to: x.enabled ? 'Yes' : 'No' }], x.reason.trim(), u.name)
    }),
    adminAudit: page => read('audit:admin', s => paged<Audit>(s.audit.filter(a => a.recordType === 'staff' || a.recordType === 'security').sort((a, b) => b.at.localeCompare(a.at)), page, 30)),
  }
}
