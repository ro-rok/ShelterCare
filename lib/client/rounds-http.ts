/* The Rounds screens over the real API. This is the only place the working app talks to the server.
   The public demo has its own in-browser implementation and never imports this file. */
import { ApiError, type Api, type ErrorCode, type Photo } from '@/components/rounds/model/api'
import { fmtDay, fmtInstant, OPERATION_LABEL } from '@/components/rounds/model/rules'
import type { AdmitInput, Audit, Case, CaseView, Change, Doc, DocField, Entry, HealthArea, Job, MediaRef, Page, Role, Staff } from '@/components/rounds/model/types'
import { validShelterDay } from '@/lib/domain/calendar'
import { documentContentPath, documentIdFromReference } from '@/lib/documents/references'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- server documents, including older ones, are loosely shaped
type Raw = Record<string, any>
const AREAS: HealthArea[] = ['ears', 'noseThroat', 'mouthTeeth', 'genitals', 'bodyCoat']
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
const day = (v: unknown) => validShelterDay(v) ?? undefined
const instant = (v: unknown) => (v ? String(v) : undefined)

/* ── Records ── */
function entry(t: Raw, i: number): Entry {
  const date = validShelterDay(t.date), by = typeof t.enteredBy === 'string' ? { name: t.enteredBy } : t.enteredBy ?? {}
  return {
    key: text(t.entryId) ?? `${date ?? 'undated'}-${i}`, entryId: text(t.entryId), date, text: String(t.text ?? ''), enteredBy: by.name ?? '', enteredById: by.userId, enteredAt: instant(t.enteredAt) ?? null, revision: t.revision ?? 1,
    ...(t.origin && { origin: { recordId: String(t.origin.recordId) } }), lateEntry: !!t.lateEntry, correctedBy: t.correctedBy?.name, correctedById: t.correctedBy?.userId, correctedAt: instant(t.correctedAt),
  }
}
function media(r: Raw): MediaRef[] {
  const out: MediaRef[] = [], add = (value: unknown, field: DocField, filename?: unknown, uploadedAt?: unknown) => { if (typeof value === 'string' && value) out.push({ value, field, filename: text(filename), uploadedAt: instant(uploadedAt) }) }
  for (const field of ['photos', 'prescriptionImages', 'prescriptionPdfs'] as const) for (const v of r[field] ?? []) add(v, field)
  for (const x of r.bloodTest?.reports ?? []) add(x.url, 'bloodTest.reports', x.filename, x.uploadedAt)
  add(r.gpsPickupLocationPhoto, 'gpsPickupLocationPhoto')
  add(r.gpsDropLocationPhoto, 'gpsDropLocationPhoto')
  return out
}
export function toCase(r: Raw): Case {
  const states = r.health?.checkboxStates ?? {}
  return {
    id: String(r._id), caseId: r.caseId ?? String(r._id), version: r.version ?? 0,
    // The same defaults the server applies to records saved before these fields existed.
    caseType: r.caseType === 'abc' ? 'abc' : 'ipd-opd', status: r.status ?? 'active', transferStatus: r.transferStatus ?? 'none', severity: r.severity ?? 'Low',
    name: text(r.name) ?? (r.tokenNumber ? `ABC-${r.tokenNumber}` : 'Unknown'), tokenNumber: text(r.tokenNumber), age: typeof r.age === 'number' ? r.age : undefined, gender: r.gender === 'male' || r.gender === 'female' ? r.gender : undefined,
    identificationMark: text(r.identificationMark), microchipped: r.microchipped ?? undefined, microchipNumber: text(r.microchipNumber),
    transferLink: r.transferLink?.linkedRecordId ? { id: String(r.transferLink.linkedRecordId), day: validShelterDay(r.transferLink.transferDate) } : undefined, transferredFromKennel: text(r.transferredFromKennel),
    admissionDate: day(r.admissionDate) ?? '', releaseDate: day(r.releaseDate), deceased: r.deceased ? { cause: r.deceased.cause ?? '', date: validShelterDay(r.deceased.date) } : undefined,
    generalCondition: r.generalCondition ?? [],
    health: Object.fromEntries(AREAS.filter(a => states[a] || r.health?.[a]).map(a => [a, states[a] ?? true])),
    healthNotes: Object.fromEntries(AREAS.filter(a => r.health?.[a]).map(a => [a, r.health[a]])),
    vaccination: r.vaccination ?? { known: false }, vaccinationDate: day(r.vaccinationDate),
    bloodTest: { required: !!r.bloodTest?.required, tests: r.bloodTest?.tests ?? [], lastReportDate: day(r.bloodTest?.lastReportDate) },
    surgeryTime: instant(r.surgeryTime), prescription: text(r.prescription), remarks: text(r.remarks), pickupLocality: text(r.pickupLocality), reporter: r.reporter ?? undefined,
    feederName: text(r.feederName), feederContact: text(r.feederContact), pickupCabDriver: text(r.pickupCabDriver), kennelCluster: text(r.kennelCluster), pickupBy: text(r.pickupBy), dropBackBy: text(r.dropBackBy),
    lastFeedingTime: instant(r.lastFeedingTime), lastDripTime: instant(r.lastDripTime),
    treatments: (r.treatments ?? []).map(entry), media: media(r),
    closureHistory: (r.closureHistory ?? []).map((c: Raw) => ({ kind: c.status === 'deceased' ? 'Recorded as deceased' : 'Released', at: String(c.reopenedAt), reopenedBy: c.reopenedBy?.name ?? '', reopenedReason: c.reopenReason ?? '' })),
    archivedAt: instant(r.archivedAt), admittedBy: r.admittedBy ?? undefined, createdAt: instant(r.createdAt) ?? '', updatedAt: instant(r.updatedAt) ?? '',
  }
}

/** The server replaces whole objects, so health and blood-test changes are sent complete. */
function toBody(patch: Partial<Case>, current?: Raw): Raw {
  const { health, healthNotes, bloodTest, ...rest } = patch, body: Raw = { ...rest }
  for (const [k, v] of Object.entries(body)) if (v === undefined) body[k] = null
  if (health || healthNotes) {
    const now = current ? toCase(current) : undefined, ticked = health ?? now?.health ?? {}, notes = healthNotes ?? now?.healthNotes ?? {}
    body.health = { ...Object.fromEntries(AREAS.filter(a => notes[a] != null).map(a => [a, notes[a]])), checkboxStates: Object.fromEntries(AREAS.map(a => [a, !!ticked[a]])) }
  }
  if (bloodTest) {
    // Reports belong to the documents commands: whatever is on the record stays exactly as it is.
    const reports = (current?.bloodTest?.reports ?? []).map((r: Raw) => ({ url: r.url, filename: r.filename, uploadedAt: r.uploadedAt }))
    body.bloodTest = { required: bloodTest.required, tests: bloodTest.tests, lastReportDate: bloodTest.lastReportDate || null, reports }
  }
  return body
}

/* ── Errors ── */
const CODES: Record<string, ErrorCode> = {
  VALIDATION: 'VALIDATION_FAILED', INVALID_CREDENTIALS: 'INVALID_CREDENTIALS', UNAUTHENTICATED: 'UNAUTHENTICATED', FORBIDDEN: 'FORBIDDEN', FIELD_PERMISSION: 'FIELD_FORBIDDEN', CSRF: 'FORBIDDEN', NOT_FOUND: 'NOT_FOUND',
  VERSION_CONFLICT: 'VERSION_CONFLICT', DOCUMENT_CONFLICT: 'VERSION_CONFLICT', CASE_LOCKED: 'RECORD_CLOSED', AMBIGUOUS_ENTRY: 'AMBIGUOUS_ENTRY', JOB_ACTIVE: 'JOB_ACTIVE', TOO_LARGE: 'TOO_LARGE', DOCUMENT_LIMIT: 'DOCUMENT_LIMIT',
  RATE_LIMITED: 'RATE_LIMITED', UPLOAD_IN_PROGRESS: 'UPLOAD_IN_PROGRESS', PROVIDER_OUTCOME_UNKNOWN: 'PROVIDER_OUTCOME_UNKNOWN', NOT_CONFIGURED: 'UNAVAILABLE', INTERNAL: 'UNAVAILABLE',
}
/** `check`: a repeat could apply twice. `repeat`: the server recognises a repeat, so sending again is safe. */
type Kind = 'read' | 'check' | 'repeat'
const LOST: Record<Kind, string> = {
  read: 'The server did not answer. Check your connection and try again.',
  check: 'No answer came back, so this may or may not have been saved. Check the record before trying again.',
  repeat: 'No answer came back. Trying again is safe: it cannot be saved twice.',
}
function fieldErrors(issues: unknown) {
  if (!Array.isArray(issues)) return undefined
  return Object.fromEntries((issues as { field: string; problem: string }[]).filter(i => i.field).map(i => [i.field.replace(/^changes\./, '').replace(/^deceased\./, '').split('.')[0], i.problem]))
}

export function httpApi(): Api {
  let revision = 0
  const listeners = new Set<() => void>(), signedOut = new Set<() => void>(), stored = new Map<string, string>()
  const changed = () => { revision++; listeners.forEach(l => l()) }

  async function send<T = Raw>(url: string, kind: Kind, init: RequestInit = {}, opts: { quiet?: boolean; onResponse?: (res: Response) => void } = {}): Promise<T> {
    if (kind !== 'read' && typeof navigator !== 'undefined' && !navigator.onLine) throw new ApiError(0, 'OFFLINE', 'This device is offline. Nothing was sent.')
    let res: Response
    try { res = await fetch(url, { cache: 'no-store', ...init }) } catch { throw new ApiError(0, kind === 'read' ? 'UNAVAILABLE' : 'NO_RESPONSE', LOST[kind]) }
    const requestId = res.headers.get('x-request-id') ?? undefined
    opts.onResponse?.(res)
    let body: Raw | null = null
    try { body = await res.json() } catch { /* a gateway page or an empty body */ }
    if (res.ok && body) return body as T
    // No code means something other than the app answered, so a write may have gone through.
    if (!body?.code || (body.code === 'INTERNAL' && kind !== 'read')) {
      if (kind !== 'read') throw new ApiError(res.status, 'NO_RESPONSE', LOST[kind], {}, requestId)
      throw new ApiError(res.status, 'UNAVAILABLE', body?.message ?? LOST.read, {}, requestId)
    }
    if (res.status === 401 && body.code !== 'INVALID_CREDENTIALS' && !opts.quiet) signedOut.forEach(l => l())
    const retryAfter = Number(body.retryAfter ?? res.headers.get('retry-after')) || undefined
    throw new ApiError(res.status, CODES[body.code] ?? 'INVALID_STATE', body.message ?? 'The request was refused.', { fields: fieldErrors(body.issues), retryAfter }, requestId)
  }
  const get = <T = Raw,>(url: string) => send<T>(url, 'read')
  async function post<T = Raw>(url: string, body: unknown, kind: Kind = 'check', headers: Record<string, string> = {}, method = 'POST') {
    const result = await send<T>(url, kind, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
    changed()
    return result
  }
  const caseUrl = (id: string) => `/api/dogs/${encodeURIComponent(id)}`
  const rawCase = (id: string) => get<Raw>(caseUrl(id))
  /** A case command. After a conflict the current record comes with the error, so nothing typed is lost. */
  async function command<T = Raw>(id: string, path: string, body: unknown, kind: Kind = 'check', headers?: Record<string, string>, method?: string): Promise<T> {
    try { return await post<T>(caseUrl(id) + path, body, kind, headers, method) }
    catch (e) {
      if (!(e instanceof ApiError) || (e.code !== 'VERSION_CONFLICT' && e.code !== 'RECORD_CLOSED')) throw e
      let current: Case | undefined
      try { current = toCase(await rawCase(id)) } catch { throw e }
      throw new ApiError(e.status, e.code, e.message, { ...e.details, current }, e.requestId)
    }
  }
  async function patchBody(id: string, patch: Partial<Case>) {
    return toBody(patch, patch.health || patch.healthNotes || patch.bloodTest ? await rawCase(id) : undefined)
  }
  async function uploadTo(url: string, field: DocField, file: File, key: string) {
    const form = new FormData()
    form.append('file', file)
    form.append('field', field)
    const result = await send<{ document: { reference: string } }>(url, 'repeat', { method: 'POST', body: form, headers: { 'Idempotency-Key': key } })
    changed()
    return result.document.reference
  }
  const person = (u: Raw): Staff => {
    const role: Role | null = u.designation === 'doctor' ? (u.is_admin ? 'admin' : 'doctor') : u.designation === 'paravet' ? 'paravet' : null
    // An account without a known role gets no screens at all.
    if (!role) throw new ApiError(403, 'FORBIDDEN', 'This account has no role that ShelterCare recognises. Ask an administrator.')
    return { id: String(u._id), name: u.name, email: u.email, role, disabled: !!u.disabled, notify: !!u.notificationsEnabled, hasDestination: !!u.notificationDestinationConfigured }
  }

  return {
    subscribe: l => { listeners.add(l); return () => void listeners.delete(l) },
    revision: () => revision,
    onSignedOut: l => { signedOut.add(l); return () => void signedOut.delete(l) },
    async session() {
      const { user } = await send<{ user: Raw | null }>('/api/auth/me', 'read', {}, { quiet: true })
      return user ? person(user) : null
    },
    async login(email, password) { return person((await post<{ user: Raw }>('/api/auth/login', { email, password }, 'repeat')).user) },
    async logout() { await post('/api/auth/logout', {}, 'repeat') },

    async listCases(q) {
      const p = new URLSearchParams({ limit: '12', page: String(q.page ?? 1), sort: `${q.sort ?? 'createdAt'}:${q.order ?? 'desc'}` })
      const filters = { q: q.q, caseType: q.caseType, status: q.status, severity: q.severity, condition: q.condition, vaccination: q.vaccination, admissionFrom: q.from, admissionTo: q.to }
      for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v)
      const d = await get<{ items: Raw[]; total: number; page: number; pages: number }>('/api/dogs?' + p)
      return { items: d.items.map(toCase), total: d.total, page: d.page, pages: d.pages, pageSize: 12 }
    },
    async worklist() {
      const all: Case[] = []
      for (let page = 1, pages = 1; page <= pages; page++) {
        const d = await get<{ items: Raw[]; pages: number }>(`/api/dogs?status=active&limit=50&sort=createdAt:asc&page=${page}`)
        pages = d.pages
        all.push(...d.items.map(toCase))
      }
      return all.filter(c => c.transferStatus !== 'moved-to-ipd')
    },
    async getCase(id): Promise<CaseView> {
      const record = toCase(await rawCase(id))
      let linked: Case | undefined
      if (record.transferLink) try { linked = toCase(await rawCase(record.transferLink.id)) } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e }
      return { record, episodes: !linked ? [record] : record.caseType === 'abc' ? [record, linked] : [linked, record] }
    },
    async history(id, page) { return auditPage(await get(`${caseUrl(id)}/audit?page=${page}&limit=30`)) },

    async admit(input, photos: Photo[], key, onStep) {
      const references: string[] = []
      for (const [i, photo] of photos.entries()) {
        onStep?.(i, photos.length)
        const known = stored.get(photo.id) ?? await uploadTo('/api/documents', 'photos', photo.file, photo.id)
        stored.set(photo.id, known)
        references.push(known)
      }
      onStep?.(photos.length, photos.length)
      const { caseType, ...fields } = input as AdmitInput
      const body: Raw = { ...toBody(fields as Partial<Case>), caseType, photos: references }
      for (const [k, v] of Object.entries(body)) if (v === null || v === '') delete body[k]
      let replayed = false
      const result = await send<Raw>('/api/dogs', 'repeat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body) }, { onResponse: res => { replayed = res.headers.get('idempotent-replay') === 'true' } })
      changed()
      return { record: toCase(result), replayed }
    },
    async updateCase(id, expectedVersion, patch) { return toCase(await command(id, '', { ...await patchBody(id, patch), expectedVersion }, 'check', undefined, 'PUT')) },
    async correct(id, expectedVersion, reason, patch) { return toCase(await command(id, '/correct', { expectedVersion, reason, changes: await patchBody(id, patch) })) },
    async recordTreatment(id, expectedVersion, value) { return toCase((await command<{ record: Raw }>(id, '/treatments', { expectedVersion, text: value })).record) },
    async correctTreatment(id, expectedVersion, x) { return toCase((await command<{ record: Raw }>(id, '/treatments/correct', { expectedVersion, reason: x.reason, date: x.day, text: x.text, ...(x.entryId && { entryId: x.entryId }) })).record) },
    async transfer(id, expectedVersion, severity, key) { return { successorId: String((await command<{ ipdRecord: Raw }>(id, '/transfer-to-ipd', { expectedVersion, severity }, 'repeat', { 'Idempotency-Key': key })).ipdRecord._id) } },
    async release(id, expectedVersion, x) { await command(id, '/release', { expectedVersion, ...x }) },
    async deceased(id, expectedVersion, cause) { await command(id, '/deceased', { expectedVersion, cause }) },
    async archive(id, expectedVersion, reason) { await command(id, '/archive', { expectedVersion, reason }) },
    async reopen(id, expectedVersion, reason, confirmation) { await command(id, '/reopen', { expectedVersion, reason, confirmation }) },

    async upload(recordId, field, file, key) { await uploadTo(caseUrl(recordId) + '/documents', field, file, key) },
    async documentInfo(m): Promise<Doc> {
      const id = documentIdFromReference(m.value)
      // Links saved before document protection have no registry entry to read.
      if (!id) return { ref: m.value, field: m.field, name: m.filename ?? '', mime: '', size: 0, state: 'available', version: 0, uploadedBy: '', uploadedAt: m.uploadedAt ?? null }
      const { document: d } = await get<{ document: Raw }>(`/api/documents/${id}`)
      return { ref: d.reference, field: d.field, name: d.originalFilename ?? '', mime: d.mimeType ?? '', size: d.bytes ?? 0, state: d.state, version: d.version ?? 0, uploadedBy: d.uploadedBy?.name ?? '', uploadedAt: instant(d.uploadedAt) ?? null }
    },
    // Anything that is neither a document reference nor a web address is never turned into a link.
    contentUrl: ref => (documentIdFromReference(ref) || /^https?:\/\//i.test(ref) ? documentContentPath(ref) : ''),
    async detach(ref, version, reason, confirmation) { await post(`/api/documents/${documentIdFromReference(ref)}/detach`, { expectedVersion: version, reason, confirmation }) },
    async detachLegacy(record, m, reason, confirmation) { await command(record.id, '/documents/detach-legacy', { expectedVersion: record.version, field: m.field, url: m.value, reason, confirmation }) },

    async listJobs(page) {
      const d = await get<{ items: Raw[]; total: number; page: number; pages: number; limit: number }>(`/api/notifications/jobs?page=${page}&limit=20`)
      return { total: d.total, page: d.page, pages: d.pages, pageSize: d.limit, items: d.items.map((j): Job => ({ id: j.id, category: j.category ?? 'manual', caseId: j.caseId, recordId: j.recordId, recipients: (j.recipients ?? []).map((r: Raw) => r.name), status: j.status, attempts: j.attempts ?? 0, maxAttempts: j.maxAttempts ?? 0, nextAt: instant(j.nextAttemptAt), failure: text(j.lastErrorClass), reason: text(j.cancellationReason), createdAt: String(j.createdAt) })) }
    },
    async queueJob(message, key) { await post('/api/notify', { message }, 'repeat', { 'Idempotency-Key': key }) },
    async cancelJob(id, reason) { await post(`/api/notifications/jobs/${encodeURIComponent(id)}/cancel`, { reason }) },
    async requeueJob(id, reason) { await post(`/api/notifications/jobs/${encodeURIComponent(id)}/requeue`, { reason }) },

    async listStaff() { return (await get<{ items: Raw[] }>('/api/users/paravets?all=true')).items.map(person) },
    async createStaff(x) { await post('/api/auth/register', x) },
    async resetPassword(userId, newPassword) { await post('/api/users/paravets/reset', { userId, newPassword }) },
    async setAccess(id, disabled, reason) { await post(`/api/users/${encodeURIComponent(id)}/access`, { disabled, reason }) },
    async setNotification(id, x) { await post(`/api/users/${encodeURIComponent(id)}/notification`, x) },
    async adminAudit(page) {
      const [log, staff] = await Promise.all([get(`/api/audit/admin?page=${page}&limit=30`), get<{ items: Raw[] }>('/api/users/paravets?all=true')])
      const names = new Map(staff.items.map(u => [String(u._id), String(u.name)]))
      return auditPage(log, names)
    },
  }
}

/* ── History ── */
function shown(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(v) ? fmtDay(v.slice(0, 10)) : /^\d{4}-\d{2}-\d{2}T/.test(v) ? fmtInstant(v) : v
  if (Array.isArray(v)) return v.map(shown).filter(Boolean).join(', ') || undefined
  if (typeof v === 'object') {
    const o = v as Raw
    if (o.redacted) return 'not kept'
    if (typeof o.text === 'string') return o.text
    return Object.entries(o).map(([k, x]) => { const s = shown(x); return s && `${k} ${s}` }).filter(Boolean).join(', ') || undefined
  }
  return String(v)
}
function change([field, v]: [string, unknown]): Change {
  const o = v as Raw
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    if (o.redacted) return { field, redacted: true }
    if ('before' in o || 'after' in o) return { field, from: shown(o.before), to: shown(o.after) }
  }
  return { field, to: shown(v) }
}
function auditPage(d: Raw, names?: Map<string, string>): Page<Audit> {
  return {
    total: d.total, page: d.page, pages: d.pages, pageSize: d.limit,
    items: (d.items as Raw[]).map(a => ({
      id: a.id, at: String(a.at), actor: a.actor?.name ?? 'The system', role: a.actor?.role === 'admin-doctor' ? 'admin' : a.actor?.role ?? null, operation: OPERATION_LABEL[a.operation] ?? a.operation,
      recordType: a.recordType, recordId: a.recordId, subject: a.recordType === 'staff' ? names?.get(a.recordId) : undefined, reason: a.reason, changes: Object.entries(a.changes ?? {}).map(change),
    })),
  }
}
