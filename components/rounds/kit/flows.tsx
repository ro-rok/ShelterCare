/* The forms behind every action: admission, ordinary edits, the audited transitions, documents and staff. */
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { newKey, type ApiError, type Photo } from '../model/api'
import { ADMIT_RESTRICTED, bloodTestDue, checkFile, dayNumber, DOC_LABEL, editableFields, FIELD_LABEL, fmtDayLong, fmtInstant, isOpen, severityFor, today, todayEntry, uploadFields, validateAdmit } from '../model/rules'
import type { AdmitInput, Case, CaseType, DocField, Entry, MediaRef, Severity, Staff } from '../model/types'
import { useApp, useRead, useWrite, type Write } from './app'
import { useUnsavedGuard } from './router'
import { CaseInput, Choice, cx, Field, LoadProblem, Problem, type Draft } from './ui'

/* ── Sign in ── */
export function useSignIn(initial: { email?: string; password?: string } = {}) {
  const { signedIn } = useApp(), w = useWrite(), [email, setEmail] = useState(initial.email ?? ''), [pass, setPass] = useState(initial.password ?? '')
  return { email, setEmail, pass, setPass, write: w, submit: async (e?: FormEvent) => { e?.preventDefault(); const r = await w.run(api => api.login(email.trim(), pass)); if (r) signedIn(r.value) } }
}

/* ── Editing permitted fields ── */
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
export function useCaseEdit(record: Case, reload: () => void, mode: 'update' | 'correct' = 'update') {
  const { role } = useApp(), w = useWrite(), [patch, setPatch] = useState<Partial<Case>>({}), [reason, setReason] = useState('')
  const draft = { ...record, ...patch } as Case, dirty = Object.keys(patch).length > 0, release = useUnsavedGuard(dirty)
  const may = role ? editableFields(role) : []
  return {
    draft, patch, dirty, reason, setReason, write: w, errors: w.error?.details.fields ?? {},
    allowed: (f: string) => may.includes(f),
    set: (p: Draft) => setPatch(x => { const n = { ...x, ...p } as Record<string, unknown>; for (const k of Object.keys(n)) if (same(n[k], (record as unknown as Record<string, unknown>)[k])) delete n[k]; return n as Partial<Case> }),
    discard: () => { setPatch({}); setReason(''); w.reset() },
    save: async () => {
      const r = await w.run(api => (mode === 'correct' ? api.correct(record.id, record.version, reason, patch) : api.updateCase(record.id, record.version, patch)))
      if (r) { release(); setPatch({}); setReason(''); reload() }
      return r
    },
    check: () => { w.reset(); reload() },
  }
}

/* ── Admission ── */
export interface AdmitSection { id: string; title: string; fields: string[] }
export const ADMIT_SECTIONS: Record<CaseType, AdmitSection[]> = {
  abc: [
    { id: 'identity', title: 'Identity', fields: ['tokenNumber', 'admissionDate', 'gender', 'age', 'identificationMark', 'microchipped', 'microchipNumber'] },
    { id: 'pickup', title: 'Pickup', fields: ['pickupLocality', 'pickupCabDriver', 'pickupBy', 'feederName', 'feederContact', 'kennelCluster'] },
    { id: 'photos', title: 'Photos', fields: ['photos'] },
    { id: 'care', title: 'Health on arrival', fields: ['vaccination', 'vaccinationDate', 'bloodTest', 'surgeryTime', 'lastFeedingTime', 'lastDripTime', 'remarks'] },
  ],
  'ipd-opd': [
    { id: 'identity', title: 'Identity', fields: ['name', 'admissionDate', 'gender', 'age', 'identificationMark', 'microchipped', 'microchipNumber'] },
    { id: 'pickup', title: 'Pickup', fields: ['pickupLocality', 'reporter', 'pickupCabDriver', 'pickupBy', 'kennelCluster'] },
    { id: 'photos', title: 'Photos', fields: ['photos'] },
    { id: 'care', title: 'Health on arrival', fields: ['generalCondition', 'health', 'vaccination', 'vaccinationDate', 'bloodTest', 'surgeryTime', 'lastFeedingTime', 'lastDripTime', 'prescription', 'remarks'] },
  ],
}
const REQUIRED: Record<CaseType, string[]> = { abc: ['tokenNumber', 'admissionDate', 'feederName', 'feederContact', 'pickupLocality', 'pickupCabDriver', 'identificationMark', 'pickupBy', 'kennelCluster', 'photos'], 'ipd-opd': ['name', 'photos'] }
export function useAdmission(initial: CaseType = 'ipd-opd') {
  const { role } = useApp(), w = useWrite(), key = useRef(''), sent = useRef('')
  const [type, setTypeRaw] = useState<CaseType>(initial), [draft, setDraft] = useState<Draft>({ admissionDate: today() }), [photos, setPhotos] = useState<Photo[]>([])
  const [shown, setShown] = useState<Set<string>>(new Set()), [done, setDone] = useState<{ record: Case; replayed: boolean } | null>(null), [step, setStep] = useState<[number, number] | null>(null)
  const dirty = (Object.keys(draft).length > 1 || photos.length > 0) && !done, release = useUnsavedGuard(dirty)
  const restricted = role === 'paravet' ? ADMIT_RESTRICTED : []
  // Conditional fields appear only when they apply, and only for a role that may set them.
  const visible = (f: string) => !restricted.includes(f) && !(f === 'microchipNumber' && !draft.microchipped) && !(f === 'vaccinationDate' && !draft.vaccination?.known)
  const sections = ADMIT_SECTIONS[type].map(s => ({ ...s, fields: s.fields.filter(visible) }))
  // Only what is on screen is sent: a value left over from the other kind of episode stays behind.
  const input = { ...Object.fromEntries(sections.flatMap(s => s.fields).flatMap(f => (f === 'health' ? ['health', 'healthNotes'] : [f])).filter(f => f !== 'photos' && (draft as Record<string, unknown>)[f] !== undefined).map(f => [f, (draft as Record<string, unknown>)[f]])), caseType: type } as AdmitInput
  const all = validateAdmit(input, photos.length, role ?? 'paravet'), server = w.error?.details.fields ?? {}
  const errors: Record<string, string> = Object.fromEntries(Object.entries({ ...all, ...server }).filter(([k]) => shown.has(k) || k in server))
  const check = (fields: string[]) => { setShown(p => new Set([...p, ...fields])); return fields.filter(f => all[f]) }
  return {
    type, draft, photos, setPhotos, sections, errors, dirty, done, step, write: w, restricted,
    required: (f: string) => REQUIRED[type].includes(f),
    severity: severityFor(type === 'abc' ? [] : draft.generalCondition ?? []),
    setType: (t: CaseType) => { setTypeRaw(t); setShown(new Set()); w.reset() },
    set: (p: Draft) => { setDraft(d => ({ ...d, ...p })); if (w.error && !w.error.ambiguous) w.reset() },
    /** Reveals errors in these fields. Returns the names that failed, so focus can move there. */
    check,
    sectionState: (id: string) => { const f = sections.find(s => s.id === id)!.fields; return f.some(x => all[x]) ? (f.some(x => errors[x]) ? 'error' : 'incomplete') : 'complete' },
    /** The same key is reused until the details change, so a retry can never admit the animal twice. */
    submit: async (): Promise<{ failed: string[] }> => {
      const bad = check(sections.flatMap(s => s.fields))
      if (bad.length) return { failed: bad }
      const body = JSON.stringify([input, photos.map(p => p.id)])
      if (sent.current !== body) { key.current = newKey(); sent.current = body }
      const r = await w.run(api => api.admit(input, photos, key.current, (n, of) => setStep([n, of])))
      setStep(null)
      if (r) { release(); setDone(r.value) }
      return { failed: [] }
    },
    restart: () => { sent.current = ''; setDraft({ admissionDate: today() }); setPhotos([]); setShown(new Set()); setDone(null); w.reset() },
  }
}
export type Admission = ReturnType<typeof useAdmission>
/** Any admission field by name, including the photo picker. */
export function AdmitField({ a, name, className, label, hint }: { a: Admission; name: string; className?: string; label?: string; hint?: ReactNode }) {
  if (name === 'photos') return <PhotoPick a={a} className={className} />
  return <CaseInput name={name} draft={a.draft} set={a.set} error={a.errors[name]} required={a.required(name)} className={className} label={label} hint={hint} />
}
function PhotoPick({ a, className }: { a: Admission; className?: string }) {
  const { sample } = useApp(), [bad, setBad] = useState(''), err = bad || a.errors.photos
  const add = (files: File[]) => {
    const ok: Photo[] = []; let message = ''
    for (const file of files) { const problem = checkFile(file, 'photos'); if (problem) message = `${file.name}: ${problem}`; else ok.push({ id: newKey(), file }) }
    // Twelve is what the server accepts from one person in ten minutes.
    if (a.photos.length + ok.length > 12) message = 'Add up to 12 photos now. More can be added to the record later.'
    setBad(message); if (ok.length) a.setPhotos([...a.photos, ...ok].slice(0, 12))
  }
  return <div className={cx('k-field k-photos', err && 'has-error', className)}><label htmlFor="photos">Photos <span className="k-req">(at least one required)</span></label><p className="k-hint" id="photos-h">JPEG, PNG, GIF or WebP, up to 3 MB each.</p>
    <input id="photos" type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple aria-describedby={cx('photos-h', err && 'photos-e')} aria-invalid={!!err || undefined} onChange={e => { add([...(e.target.files ?? [])]); e.target.value = '' }} />
    {sample && <button type="button" className="k-btn" onClick={() => add([sample('image')])}>Use a sample photo</button>}
    {a.photos.length > 0 && <ul className="k-files">{a.photos.map(p => <li key={p.id}>{p.file.name} <button type="button" onClick={() => a.setPhotos(a.photos.filter(x => x.id !== p.id))} aria-label={`Remove ${p.file.name}`}>Remove</button></li>)}</ul>}{err && <p className="k-error" id="photos-e">{err}</p>}</div>
}

/* ── Transitions ── */
export type Action = 'transfer' | 'release' | 'deceased' | 'correct' | 'archive' | 'reopen'
export const ACTION: Record<Action, { label: string; summary: string }> = {
  transfer: { label: 'Move to IPD', summary: 'Closes this ABC episode and opens a linked IPD episode. Earlier entries stay visible in both.' },
  release: { label: 'Release', summary: 'Closes the episode. If this was a mistake, an administrator can reopen it with a reason.' },
  deceased: { label: 'Record death', summary: 'Closes the episode and records the cause. If this was a mistake, an administrator can reopen it with a reason.' },
  correct: { label: 'Correct record', summary: 'Changes saved details. The earlier value, your name and your reason stay in the history.' },
  archive: { label: 'Archive', summary: 'Removes the case from the register. Nothing is deleted.' },
  reopen: { label: 'Reopen', summary: 'Makes a mistakenly closed episode active again. The closure stays in the history.' },
}
/** Only actions this person may take on this record, in this state. */
export function useActions(c: Case): Action[] {
  const { can } = useApp(), out: Action[] = [], open = isOpen(c), moved = c.transferStatus === 'moved-to-ipd'
  if (open && c.caseType === 'abc' && can('case:transfer')) out.push('transfer')
  if (open && can('case:close')) out.push('release')
  if (can('case:correct') && !c.archivedAt) out.push('correct')
  if (open && can('case:close')) out.push('deceased')
  if (c.status !== 'active' && !moved && !c.archivedAt && can('case:reopen')) out.push('reopen')
  if (!c.archivedAt && can('case:archive')) out.push('archive')
  return out
}
const correctable = (c: Case) => [c.caseType === 'abc' ? 'tokenNumber' : 'name', 'age', 'gender', 'identificationMark', 'admissionDate', 'generalCondition', 'severity', 'health', 'vaccination', 'vaccinationDate', 'bloodTest', 'surgeryTime', 'prescription', 'remarks', 'microchipped', 'microchipNumber', 'kennelCluster', 'pickupLocality', 'pickupCabDriver', 'pickupBy', 'dropBackBy', 'reporter', 'feederName', 'feederContact', ...(c.status === 'released' ? ['releaseDate'] : []), ...(c.status === 'deceased' ? ['deceased'] : [])]
/** Complete form for one transition. */
export function ActionForm({ action, record, onDone, onCancel, onReload, className }: { action: Action; record: Case; onDone: (r: { goTo?: string }) => void; onCancel: () => void; onReload: () => void; className?: string }) {
  const w = useWrite(), [f, setF] = useState<Record<string, string>>({ releaseDate: today() }), key = useRef(''), sent = useRef(''), edit = useCaseEdit(record, onReload, 'correct')
  const [field, setField] = useState('identificationMark'), err = w.error?.details.fields ?? {}, set = (k: string) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value })), W = action === 'correct' ? edit.write : w, busy = W.state === 'saving'
  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (action === 'correct') { if (await edit.save()) onDone({}); return }
    const v = record.version, id = record.id
    let goTo: string | undefined
    const r = await w.run(async api => {
      if (action === 'transfer') {
        const body = `${v}:${f.severity}`
        if (sent.current !== body) { key.current = newKey(); sent.current = body }
        goTo = '/dogs/' + (await api.transfer(id, v, f.severity as Severity, key.current)).successorId
      } else if (action === 'release') await api.release(id, v, { releaseDate: f.releaseDate || undefined, dropBackBy: f.dropBackBy?.trim() || undefined, vaccinationDate: f.vaccinationDate || undefined })
      else if (action === 'deceased') await api.deceased(id, v, f.cause ?? '')
      else if (action === 'archive') { await api.archive(id, v, f.reason ?? ''); goTo = '/dogs' }
      else await api.reopen(id, v, f.reason ?? '', f.confirm ?? '')
    })
    if (r) { onReload(); onDone({ goTo }) }
  }
  const death = edit.draft.deceased ?? { cause: '', date: today() }
  // Only a transfer carries a key the server recognises, so only it may be sent again without checking first.
  const retry = W.error?.code !== 'NO_RESPONSE' || action === 'transfer' ? () => void submit() : undefined
  return <form className={cx('k-form k-action', className)} onSubmit={submit} noValidate data-action={action}>
    <p className="k-lead">{ACTION[action].summary}</p>
    {action === 'transfer' && <><dl className="k-facts"><div><dt>Token</dt><dd>{record.tokenNumber}</dd></div><div><dt>Admitted</dt><dd>{fmtDayLong(record.admissionDate)}{dayNumber(record) != null ? `, day ${dayNumber(record)}` : ''}</dd></div><div><dt>Entries carried over</dt><dd>{record.treatments.length}</dd></div></dl><Choice<Severity> legend="Severity you assessed" required value={f.severity as Severity} error={err.severity} options={[{ value: 'Low', label: 'Low' }, { value: 'Moderate', label: 'Moderate' }, { value: 'High', label: 'High' }]} onChange={severity => setF(x => ({ ...x, severity }))} hint="Nothing is chosen for you." /></>}
    {action === 'release' && <><Field label="Release date" error={err.releaseDate} required><input type="date" max={today()} min={record.admissionDate || undefined} value={f.releaseDate ?? ''} onChange={set('releaseDate')} /></Field><Field label="Dropped back by" error={err.dropBackBy}><input maxLength={200} value={f.dropBackBy ?? ''} onChange={set('dropBackBy')} /></Field><Field label="Vaccination date, if given" error={err.vaccinationDate}><input type="date" max={today()} value={f.vaccinationDate ?? ''} onChange={set('vaccinationDate')} /></Field></>}
    {action === 'deceased' && <Field label="Cause of death" error={err.cause} required><textarea rows={3} maxLength={4000} value={f.cause ?? ''} onChange={set('cause')} /></Field>}
    {action === 'correct' && <><Field label="What needs correcting"><select value={field} onChange={e => { edit.discard(); setField(e.target.value) }}>{correctable(record).map(x => <option key={x} value={x}>{x === 'deceased' ? 'Date and cause of death' : FIELD_LABEL[x] ?? x}</option>)}</select></Field>
      {field === 'deceased' ? <><Field label="Date of death" error={edit.errors.date}><input type="date" max={today()} value={death.date ?? ''} onChange={e => edit.set({ deceased: { ...death, date: e.target.value } })} /></Field><Field label="Cause of death" error={edit.errors.cause}><textarea rows={3} maxLength={4000} value={death.cause} onChange={e => edit.set({ deceased: { ...death, cause: e.target.value } })} /></Field></> : <CaseInput key={field} name={field} draft={edit.draft} set={edit.set} error={edit.errors[field]} />}
      <Field label="Reason for the correction" error={edit.errors.reason} required hint="At least 5 characters. Kept in the history."><textarea rows={2} maxLength={500} value={edit.reason} onChange={e => edit.setReason(e.target.value)} /></Field></>}
    {(action === 'archive' || action === 'reopen') && <Field label="Reason" error={err.reason} required hint="At least 5 characters. Kept in the history."><textarea rows={2} maxLength={500} value={f.reason ?? ''} onChange={set('reason')} /></Field>}
    {action === 'reopen' && <Field label="Type REOPEN to confirm" error={err.confirmation} required><input autoComplete="off" value={f.confirm ?? ''} onChange={set('confirm')} /></Field>}
    <Problem write={W} opened={record} onReload={() => { W.reset(); onReload() }} onRetry={retry} />
    <div className="k-actions"><button className={cx('k-btn k-primary', action === 'deceased' && 'k-danger')} disabled={busy || W.wait > 0 || (action === 'correct' && !edit.dirty)}>{busy ? 'Saving' : ACTION[action].label}</button><button type="button" className="k-btn" onClick={onCancel} disabled={busy}>Cancel</button></div>
  </form>
}

/** Corrects a past day, or adds one that was missed. Doctor or administrator only. */
export function CorrectEntryForm({ record, day, entry, onDone, onCancel, onReload, className }: { record: Case; day: string; entry?: Entry; onDone: () => void; onCancel: () => void; onReload: () => void; className?: string }) {
  const w = useWrite(), [text, setText] = useState(entry?.text ?? ''), [reason, setReason] = useState(''), err = w.error?.details.fields ?? {}, release = useUnsavedGuard(!!reason || text !== (entry?.text ?? ''))
  const submit = async (e?: FormEvent) => { e?.preventDefault(); if (await w.run(api => api.correctTreatment(record.id, record.version, { day, text, reason, entryId: entry?.entryId }))) { release(); onReload(); onDone() } }
  return <form className={cx('k-form k-action', className)} onSubmit={submit} noValidate data-action="correct-entry"><p className="k-lead">{entry ? `Correct the entry for ${fmtDayLong(day)}. The original stays in the history.` : `Add a late entry for ${fmtDayLong(day)}. It will be marked as added later.`}</p>
    <Field label={entry ? 'Corrected entry' : 'What happened that day'} error={err.text} required><textarea rows={3} maxLength={4000} value={text} onChange={e => setText(e.target.value)} /></Field><Field label="Reason" error={err.reason} required hint="At least 5 characters. Kept in the history."><input maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    <Problem write={w} opened={record} onReload={() => { w.reset(); onReload() }} onRetry={w.error?.code === 'NO_RESPONSE' ? undefined : () => void submit()} /><div className="k-actions"><button className="k-btn k-primary" disabled={w.state === 'saving' || w.wait > 0}>{w.state === 'saving' ? 'Saving' : entry ? 'Save correction' : 'Add late entry'}</button><button type="button" className="k-btn" onClick={onCancel}>Cancel</button></div></form>
}

/* ── Documents ── */
export const fmtSize = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB')
const ACCEPT = (field: DocField) => (field === 'prescriptionPdfs' || field === 'bloodTest.reports' ? 'application/pdf' : 'image/jpeg,image/png,image/gif,image/webp')
/** One file at a time. The key stays with the chosen file, so sending it again can never store it twice. */
export function useUpload(record: Case, onSent: () => void) {
  const w = useWrite(), last = useRef<{ file: File; field: DocField; key: string } | null>(null)
  const [bad, setBad] = useState('')
  const send = async (file: File, field: DocField) => {
    const problem = checkFile(file, field)
    setBad(problem)
    if (problem) return false
    if (last.current?.file !== file || last.current.field !== field) last.current = { file, field, key: newKey() }
    const key = last.current.key
    // A refused upload is finished for good: the next attempt needs a new key.
    const r = await w.run(api => api.upload(record.id, field, file, key).catch((e: unknown) => { if ((e as ApiError).code === 'INVALID_STATE') last.current = null; throw e }))
    if (r) last.current = null
    onSent()
    return !!r
  }
  return { write: w, bad, send, retry: () => { const x = last.current; if (x) void send(x.file, x.field) }, reset: () => { setBad(''); last.current = null; w.reset() } }
}
export const Uploading = () => <div className="k-progress" role="status"><progress aria-label="Upload in progress" /><span>Uploading</span></div>
export function UploadForm({ record, onDone, className }: { record: Case; onDone: () => void; className?: string }) {
  const { role, sample } = useApp(), up = useUpload(record, onDone), fields = role ? uploadFields(role) : [], [field, setField] = useState<DocField>('photos'), [file, setFile] = useState<File | null>(null), input = useRef<HTMLInputElement>(null)
  const busy = up.write.state === 'saving', pdf = ACCEPT(field) === 'application/pdf'
  const send = async (f: File) => { if (await up.send(f, field)) { setFile(null); if (input.current) input.current.value = '' } }
  return <form className={cx('k-form k-upload', className)} onSubmit={e => { e.preventDefault(); if (file) void send(file) }}>
    <Field label="Kind of document"><select value={field} onChange={e => { setField(e.target.value as DocField); setFile(null); if (input.current) input.current.value = ''; up.reset() }}>{fields.map(f => <option key={f} value={f}>{DOC_LABEL[f]}</option>)}</select></Field>
    <Field label="File" hint={`${pdf ? 'PDF' : 'JPEG, PNG, GIF or WebP'}, up to 3 MB, one at a time`} error={up.bad}><input ref={input} type="file" accept={ACCEPT(field)} disabled={busy} onChange={e => { setFile(e.target.files?.[0] ?? null); up.reset() }} /></Field>
    {busy && <Uploading />}<Problem write={up.write} onRetry={up.retry} />{up.write.state === 'saved' && <p role="status" className="k-saved">Upload confirmed</p>}
    <div className="k-actions"><button className="k-btn k-primary" disabled={!file || busy || up.write.wait > 0}>{busy ? 'Uploading' : 'Upload'}</button>{sample && <button type="button" className="k-btn" disabled={busy} onClick={() => void send(sample(pdf ? 'pdf' : 'image'))}>Upload a sample</button>}</div></form>
}
/** Shows one file. The content is asked for by reference, and access is checked each time. */
export function DocView({ media, record, className, children }: { media: MediaRef; record: Case; className?: string; children?: ReactNode }) {
  const { api } = useApp(), r = useRead(a => a.documentInfo(media), [media.value])
  if (r.status === 'loading') return <figure className={cx('k-docview', className)}><div className="k-skel" style={{ height: 260 }} role="status" aria-label="Opening document" /></figure>
  if (r.status === 'error') return <figure className={cx('k-docview', className)}><LoadProblem error={r.error} reload={r.reload} /></figure>
  const d = r.data, url = api.contentUrl(media.value), name = d.name || DOC_LABEL[media.field], image = d.mime ? d.mime.startsWith('image/') : ACCEPT(media.field) !== 'application/pdf'
  return <><figure className={cx('k-docview', className)}>
    {d.state !== 'available' ? <p>This upload is not confirmed, so it cannot be opened.</p>
      : image ? <img src={url} alt={`${DOC_LABEL[media.field]} of ${record.name}: ${name}`} />
      : <p><a className="k-btn" href={url} target="_blank" rel="noreferrer">Open the PDF in a new tab</a></p>}
    <figcaption>{DOC_LABEL[media.field]}{d.name ? `, ${d.name}` : ''}{d.size ? `, ${fmtSize(d.size)}` : ''}.{d.uploadedBy ? ` Added by ${d.uploadedBy}, ${fmtInstant(d.uploadedAt)}.` : ''}{!media.value.startsWith('doc:') && ' Saved before documents were protected, so anyone with its address can open it.'}</figcaption>
  </figure>{children}</>
}
export function DetachForm({ record, media, onDone, onCancel, onReload, className }: { record: Case; media: MediaRef; onDone: () => void; onCancel: () => void; onReload: () => void; className?: string }) {
  const w = useWrite(), [reason, setReason] = useState(''), [confirm, setConfirm] = useState(''), err = w.error?.details.fields ?? {}, legacy = !media.value.startsWith('doc:'), info = useRead(a => a.documentInfo(media), [media.value], { skip: legacy })
  const submit = async (e?: FormEvent) => { e?.preventDefault(); if (await w.run(api => (legacy ? api.detachLegacy(record, media, reason, confirm) : api.detach(media.value, info.data!.version, reason, confirm)))) { onReload(); onDone() } }
  const name = info.data?.name || media.filename || DOC_LABEL[media.field]
  return <form className={cx('k-form k-action', className)} onSubmit={submit} noValidate data-action="detach"><p className="k-lead">{legacy ? 'This removes an older link from the record. The link was saved before document protection, so whoever already has it may still be able to open it.' : `${name} will no longer open from this record. The file and its history are kept, and nothing is deleted.`}</p>
    <Field label="Reason" error={err.reason} required hint="At least 5 characters. Kept in the history."><input maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></Field><Field label="Type DETACH to confirm" error={err.confirmation} required><input autoComplete="off" value={confirm} onChange={e => setConfirm(e.target.value)} /></Field>
    {info.status === 'error' && !legacy && <LoadProblem error={info.error} reload={info.reload} />}<Problem write={w} opened={record} onReload={() => { w.reset(); info.reload(); onReload() }} onRetry={w.error?.code === 'NO_RESPONSE' ? undefined : () => void submit()} /><div className="k-actions"><button className="k-btn k-primary k-danger" disabled={w.state === 'saving' || (!legacy && !info.data)}>{w.state === 'saving' ? 'Saving' : 'Detach'}</button><button type="button" className="k-btn" onClick={onCancel}>Cancel</button></div></form>
}

/* ── Staff and notifications ── */
/** One reason, one button. For staff access and notification decisions. */
export function ReasonForm({ lead, submit: label, run, onDone, onCancel, danger, className, children }: { lead: ReactNode; submit: string; run: (api: ReturnType<typeof useApp>['api'], reason: string) => Promise<unknown>; onDone: () => void; onCancel: () => void; danger?: boolean; className?: string; children?: (w: Write) => ReactNode }) {
  const w = useWrite(), [reason, setReason] = useState(''), send = async (e?: FormEvent) => { e?.preventDefault(); if (await w.run(api => run(api, reason))) onDone() }
  return <form className={cx('k-form k-action', className)} onSubmit={send} noValidate><div className="k-lead">{lead}</div>{children?.(w)}<Field label="Reason" required hint="At least 5 characters. Kept in the history." error={w.error?.details.fields?.reason}><input maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></Field><Problem write={w} onRetry={() => void send()} /><div className="k-actions"><button className={cx('k-btn k-primary', danger && 'k-danger')} disabled={w.state === 'saving' || w.wait > 0}>{w.state === 'saving' ? 'Saving' : label}</button><button type="button" className="k-btn" onClick={onCancel}>Cancel</button></div></form>
}
export function AlertForm({ person, onDone, onCancel }: { person: Staff; onDone: () => void; onCancel: () => void }) {
  const [destination, setDestination] = useState(''), stop = person.notify
  return <ReasonForm lead={stop ? `${person.name} will no longer be chosen for operational alerts.` : `${person.name} can be chosen for operational alerts.`} submit={stop ? 'Stop alerts' : 'Allow alerts'} run={(api, reason) => api.setNotification(person.id, { enabled: !stop, reason, ...(!stop && destination.trim() && { destination: destination.trim() }) })} onDone={onDone} onCancel={onCancel}>
    {w => !stop && <Field label="Phone number for alerts" hint={person.hasDestination ? 'One is stored and is never shown. Leave empty to keep it.' : 'None is stored yet. It is never shown after saving.'} error={w.error?.details.fields?.destination}><input type="tel" autoComplete="off" value={destination} onChange={e => setDestination(e.target.value)} /></Field>}
  </ReasonForm>
}
export function StaffForm({ onDone, className }: { onDone: () => void; className?: string }) {
  const empty = { name: '', email: '', password: '' }, w = useWrite(), [x, set] = useState(empty), err = w.error?.details.fields ?? {}, send = async (e?: FormEvent) => { e?.preventDefault(); if (await w.run(api => api.createStaff({ ...x, designation: 'paravet' }))) { set(empty); onDone() } }
  return <form className={cx('k-form', className)} onSubmit={send} noValidate><Field label="Name" error={err.name} required><input autoComplete="off" maxLength={100} value={x.name} onChange={e => set({ ...x, name: e.target.value })} /></Field><Field label="Email" error={err.email} required><input type="email" autoComplete="off" value={x.email} onChange={e => set({ ...x, email: e.target.value })} /></Field><Field label="Temporary password" hint="At least 12 characters" error={err.password} required><input type="password" autoComplete="new-password" value={x.password} onChange={e => set({ ...x, password: e.target.value })} /></Field><Problem write={w} onRetry={w.error?.code === 'NO_RESPONSE' ? undefined : () => void send()} />{w.state === 'saved' && <p role="status" className="k-saved">Paravet account created</p>}<div className="k-actions"><button className="k-btn k-primary" disabled={w.state === 'saving' || w.wait > 0}>{w.state === 'saving' ? 'Creating' : 'Create paravet account'}</button></div></form>
}
export function PasswordForm({ id, name, onDone, onCancel, className }: { id: string; name: string; onDone: () => void; onCancel: () => void; className?: string }) {
  const w = useWrite(), [p, set] = useState(''), send = async (e?: FormEvent) => { e?.preventDefault(); if (await w.run(api => api.resetPassword(id, p))) onDone() }
  return <form className={cx('k-form k-action', className)} onSubmit={send} noValidate><p className="k-lead">{name} will be signed out everywhere and must use the new password.</p><Field label="New password" hint="At least 12 characters" error={w.error?.details.fields?.newPassword ?? w.error?.details.fields?.password} required><input type="password" autoComplete="new-password" value={p} onChange={e => set(e.target.value)} /></Field><Problem write={w} onRetry={() => void send()} /><div className="k-actions"><button className="k-btn k-primary" disabled={w.state === 'saving' || w.wait > 0}>{w.state === 'saving' ? 'Saving' : 'Set password'}</button><button type="button" className="k-btn" onClick={onCancel}>Cancel</button></div></form>
}
export function QueueForm({ onDone, className }: { onDone: () => void; className?: string }) {
  const w = useWrite(), [m, setM] = useState(''), key = useRef(''), sent = useRef(''), send = async (e?: FormEvent) => {
    e?.preventDefault()
    if (sent.current !== m) { key.current = newKey(); sent.current = m }
    if (await w.run(api => api.queueJob(m, key.current))) { sent.current = ''; setM(''); onDone() }
  }
  return <form className={cx('k-form', className)} onSubmit={send} noValidate><Field label="Message to staff" error={w.error?.details.fields?.message} required><textarea rows={2} maxLength={1000} value={m} onChange={e => setM(e.target.value)} /></Field><Problem write={w} onRetry={() => void send()} />{w.state === 'saved' && <p role="status" className="k-saved">Queued. It has not been sent.</p>}<div className="k-actions"><button className="k-btn k-primary" disabled={w.state === 'saving' || w.wait > 0}>{w.state === 'saving' ? 'Queueing' : 'Queue message'}</button></div></form>
}
/** Plain-text handover summary. Leaves out personal contact details. */
export const handover = (c: Case) => [`${c.name} (${c.caseType === 'abc' ? 'ABC' : 'IPD/OPD'})`, `Admitted ${fmtDayLong(c.admissionDate)}${dayNumber(c) != null ? `, day ${dayNumber(c)}` : ''}`, `Severity: ${c.severity}. Condition: ${c.generalCondition.join(', ') || 'not recorded'}`, bloodTestDue(c) ? 'Blood test due' : '', `Today: ${todayEntry(c)?.text ?? 'no entry yet'}`].filter(Boolean).join('\n')
