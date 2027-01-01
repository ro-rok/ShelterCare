import { cloneElement, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactElement, type ReactNode } from 'react'
import type { ApiError } from '../model/api'
import { AGE_GROUPS, at, BLOOD_TESTS, CONDITIONS, dayOf, display, FIELD_LABEL, fmtTime, HEALTH_AREAS, today } from '../model/rules'
import type { Case } from '../model/types'
import type { Write } from './app'

export const cx = (...c: unknown[]) => c.filter(Boolean).join(' ')

/** Native modal: focus is trapped, Escape closes, focus returns to the opener. */
export function Dialog({ open, onClose, title, children, className, busy }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), from = useRef<Element | null>(null)
  useEffect(() => { const d = ref.current!; if (open && !d.open) { from.current = document.activeElement; /* A guided demo keeps its own bar in reach, so there the panel is not modal. */ if (document.documentElement.classList.contains('touring')) d.show(); else d.showModal() } else if (!open && d.open) d.close(); if (!open && from.current instanceof HTMLElement) { from.current.focus(); from.current = null } }, [open])
  return <dialog ref={ref} className={cx('k-dialog', className)} aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!busy) onClose() }} onKeyDown={e => { if (e.key === 'Escape' && !ref.current!.matches(':modal') && !busy) onClose() }} onMouseDown={e => { if (e.target === ref.current && !busy) onClose() }}>
    {open && <div className="k-dialog-body"><header className="k-dialog-head"><h2 id={id}>{title}</h2><button type="button" className="k-x" onClick={onClose} disabled={busy} aria-label="Close">×</button></header>{children}</div>}
  </dialog>
}
/** Label, hint and error wired to one control. */
export function Field({ label, hint, error, required, children, className }: { label: string; hint?: ReactNode; error?: string; required?: boolean; children: ReactElement<Record<string, unknown>>; className?: string }) {
  const id = useId()
  return <div className={cx('k-field', error && 'has-error', className)}>
    <label htmlFor={id}>{label}{required && <span className="k-req"> (required)</span>}</label>{hint && <p className="k-hint" id={id + 'h'}>{hint}</p>}
    {cloneElement(children, { id, 'aria-describedby': cx(hint && id + 'h', error && id + 'e') || undefined, 'aria-invalid': error ? true : undefined, required: undefined, 'aria-required': required || undefined })}
    {error && <p className="k-error" id={id + 'e'}>{error}</p>}
  </div>
}
export function Choice<T extends string>({ legend, value, options, onChange, error, hint, name, required, className }: { legend: string; value?: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void; error?: string; hint?: string; name?: string; required?: boolean; className?: string }) {
  const id = useId()
  return <fieldset className={cx('k-choice', error && 'has-error', className)} aria-describedby={cx(hint && id + 'h', error && id + 'e') || undefined}><legend>{legend}{required && <span className="k-req"> (required)</span>}</legend>{hint && <p className="k-hint" id={id + 'h'}>{hint}</p>}
    <div className="k-options">{options.map(o => <label key={o.value} className="k-option"><input type="radio" name={name ?? id} checked={value === o.value} onChange={() => onChange(o.value)} /><span>{o.label}{o.hint && <small>{o.hint}</small>}</span></label>)}</div>{error && <p className="k-error" id={id + 'e'}>{error}</p>}</fieldset>
}
/** Shelter-time date and time held as a UTC instant. */
function Instant({ value, onChange, ...p }: { value?: string; onChange: (v?: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const local = value ? `${dayOf(value)}T${fmtTime(value)}` : ''
  return <span className="k-instant"><input type="datetime-local" {...p} value={local} onChange={e => { const [d, t] = e.target.value.split('T'); onChange(d && t ? at(d, t) : undefined) }} /><button type="button" className="k-now" onClick={() => onChange(new Date().toISOString())}>Now</button></span>
}
export type Draft = Partial<Case>
/** The right control for any case field, by name. Concepts decide order, grouping and placement. */
export function CaseInput({ name, draft, set, error, required, label, hint, className }: { name: string; draft: Draft; set: (p: Draft) => void; error?: string; required?: boolean; label?: string; hint?: ReactNode; className?: string }) {
  const L = label ?? FIELD_LABEL[name] ?? name, f = { label: L, error, required, hint, className }, v = (draft as Record<string, unknown>)[name]
  switch (name) {
    case 'gender': return <Choice legend={L} value={draft.gender} error={error} className={className} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]} onChange={gender => set({ gender })} />
    case 'severity': return <Choice legend={L} value={draft.severity} error={error} hint={hint as string} className={className} options={['Low', 'Moderate', 'High'].map(x => ({ value: x as Case['severity'], label: x }))} onChange={severity => set({ severity })} />
    case 'age': if (draft.caseType === 'abc' && (draft.age == null || AGE_GROUPS.some(g => g.value === draft.age))) return <Choice legend="Age group" value={draft.age == null ? undefined : String(draft.age)} error={error} className={className} options={AGE_GROUPS.map(g => ({ value: String(g.value), label: g.label }))} onChange={x => set({ age: Number(x) })} />
      return <Field {...f} hint={hint ?? 'Years, 0 to 40'}><input type="number" inputMode="numeric" min={0} max={40} value={draft.age ?? ''} onChange={e => set({ age: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
    case 'admissionDate': case 'vaccinationDate': case 'releaseDate': return <Field {...f}><input type="date" max={today()} value={(v as string) ?? ''} onChange={e => set({ [name]: e.target.value || undefined })} /></Field>
    case 'lastFeedingTime': case 'lastDripTime': case 'surgeryTime': return <Field {...f} hint={hint ?? 'Shelter time (IST)'}><InstantControl value={v as string} onChange={x => set({ [name]: x })} /></Field>
    case 'remarks': case 'prescription': return <Field {...f}><textarea rows={3} maxLength={4000} value={(v as string) ?? ''} onChange={e => set({ [name]: e.target.value })} /></Field>
    case 'generalCondition': return <Conditions value={draft.generalCondition ?? []} onChange={generalCondition => set({ generalCondition })} label={L} className={className} />
    case 'health': return <fieldset className={cx('k-choice', className)}><legend>{L}</legend><p className="k-hint">Mark areas with a finding</p><div className="k-options">{HEALTH_AREAS.map(h => <label key={h.key} className="k-option"><input type="checkbox" checked={!!draft.health?.[h.key]} onChange={e => set({ health: { ...draft.health, [h.key]: e.target.checked } })} /><span>{h.label}</span></label>)}</div>
      {HEALTH_AREAS.filter(h => draft.health?.[h.key] || draft.healthNotes?.[h.key]).map(h => <Field key={h.key} label={`${h.label}: what was found`}><input maxLength={200} value={draft.healthNotes?.[h.key] ?? ''} onChange={e => set({ healthNotes: { ...draft.healthNotes, [h.key]: e.target.value } })} /></Field>)}</fieldset>
    case 'vaccination': { const x = draft.vaccination ?? { known: false }; return <fieldset className={cx('k-choice', className)}><legend>{L}</legend><div className="k-options"><label className="k-option"><input type="radio" name="vacc" checked={!x.known} onChange={() => set({ vaccination: { known: false } })} /><span>Not known</span></label><label className="k-option"><input type="radio" name="vacc" checked={x.known} onChange={() => set({ vaccination: { ...x, known: true } })} /><span>Known</span></label>{x.known && <><label className="k-option"><input type="checkbox" checked={!!x.rabies} onChange={e => set({ vaccination: { ...x, rabies: e.target.checked } })} /><span>Rabies</span></label><label className="k-option"><input type="checkbox" checked={!!x.nineInOne} onChange={e => set({ vaccination: { ...x, nineInOne: e.target.checked } })} /><span>9-in-1</span></label></>}</div></fieldset> }
    case 'bloodTest': { const x = draft.bloodTest ?? { required: false, tests: [] }, names = [...BLOOD_TESTS, ...x.tests.filter(t => !BLOOD_TESTS.includes(t))]; return <fieldset className={cx('k-choice k-chips', className)}><legend>{L}</legend><div className="k-options"><label className="k-option"><input type="radio" name="blood" checked={!x.required} onChange={() => set({ bloodTest: { ...x, required: false } })} /><span>Not required</span></label><label className="k-option"><input type="radio" name="blood" checked={x.required} onChange={() => set({ bloodTest: { ...x, required: true } })} /><span>Required</span></label></div>
      {x.required && <><p className="k-hint">Tests asked for</p><div className="k-options">{names.map(t => <label key={t} className="k-option"><input type="checkbox" checked={x.tests.includes(t)} onChange={e => set({ bloodTest: { ...x, tests: e.target.checked ? [...x.tests, t] : x.tests.filter(y => y !== t) } })} /><span>{t}</span></label>)}</div><Field label="Last report date"><input type="date" max={today()} value={x.lastReportDate ?? ''} onChange={e => set({ bloodTest: { ...x, lastReportDate: e.target.value || undefined } })} /></Field></>}</fieldset> }
    case 'microchipped': return <fieldset className={cx('k-choice', className)}><legend>{L}</legend><div className="k-options">{[true, false].map(b => <label key={String(b)} className="k-option"><input type="radio" name="chip" checked={draft.microchipped === b} onChange={() => set({ microchipped: b })} /><span>{b ? 'Yes' : 'No'}</span></label>)}</div></fieldset>
    case 'reporter': return <fieldset className={cx('k-choice', className)}><legend>{L}</legend>{([['name', 'Name', 'text'], ['contact', 'Contact number', 'tel'], ['address', 'Address', 'text']] as const).map(([k, label, type]) => <Field key={k} label={label} error={k === 'name' ? error : undefined}><input type={type} autoComplete="off" maxLength={200} value={draft.reporter?.[k] ?? ''} onChange={e => set({ reporter: { ...draft.reporter, [k]: e.target.value } })} /></Field>)}</fieldset>
    default: return <Field {...f}><input type={name === 'feederContact' ? 'tel' : 'text'} autoComplete="off" maxLength={200} value={(v as string) ?? ''} onChange={e => set({ [name]: e.target.value })} /></Field>
  }
}
const InstantControl = (p: { value?: string; onChange: (v?: string) => void }) => <Instant {...p} />
export function Conditions({ value, onChange, label = 'General condition', className }: { value: string[]; onChange: (v: string[]) => void; label?: string; className?: string }) {
  const [own, setOwn] = useState(''), all = [...CONDITIONS, ...value.filter(v => !CONDITIONS.includes(v) && v !== 'ABC')]
  const add = () => { const t = own.trim(); if (t && !value.includes(t)) onChange([...value, t]); setOwn('') }
  return <fieldset className={cx('k-choice k-chips', className)}><legend>{label}</legend><div className="k-options">{all.map(c => <label key={c} className="k-option"><input type="checkbox" checked={value.includes(c)} onChange={e => onChange(e.target.checked ? [...value, c] : value.filter(x => x !== c))} /><span>{c}</span></label>)}</div><div className="k-inline"><Field label="Another condition"><input value={own} onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} /></Field><button type="button" className="k-btn" onClick={add} disabled={!own.trim()}>Add</button></div></fieldset>
}

/** The single place that explains a failed request. It never says something was saved unless it was. */
export function Problem({ write, onReload, onRetry, opened: record, className }: { write: Pick<Write, 'error' | 'wait'>; onReload?: () => void; onRetry?: () => void; /** The record as this screen loaded it, to show what changed. */ opened?: Case; className?: string }) {
  const e = write.error, [held, hold] = useState<{ e: ApiError | null; record?: Case }>({ e: null })
  // Keep the record as it was when the save failed, even if the screen refreshes behind the message.
  if (held.e !== e) hold({ e, record })
  if (!e) return null
  const opened = held.record
  const cur = e.details.current, diffs = cur && opened ? Object.keys(FIELD_LABEL).filter(k => !['treatment', 'treatments', 'deceased', 'photos', 'photoNames', 'prescriptionImages', 'prescriptionPdfs', 'field', 'recordId', 'provider', 'severityAtTransfer'].includes(k) && k in { ...opened, ...cur } && display(opened, k) !== display(cur, k)) : []
  const newEntries = cur && opened ? cur.treatments.filter(t => !opened.treatments.some(o => o.key === t.key && o.revision === t.revision && o.text === t.text)) : []
  const title = e.code === 'VERSION_CONFLICT' ? 'This record changed while you were working' : e.ambiguous ? 'Check before you retry' : e.code === 'RATE_LIMITED' ? 'Wait a moment' : e.code === 'VALIDATION_FAILED' ? 'Check the details' : ['FORBIDDEN', 'FIELD_FORBIDDEN'].includes(e.code) ? 'Not allowed for your role' : 'Not saved'
  return <div role="alert" className={cx('k-problem', e.ambiguous && 'is-ambiguous', e.code === 'VERSION_CONFLICT' && 'is-conflict', className)} data-code={e.code}>
    <strong>{title}</strong><p>{e.message}</p>
    {(diffs.length > 0 || newEntries.length > 0) && <dl className="k-diff">{diffs.map(k => <div key={k}><dt>{FIELD_LABEL[k]}</dt><dd><del>{display(opened!, k)}</del> <ins>{display(cur!, k)}</ins></dd></div>)}{newEntries.map(t => <div key={t.key}><dt>Entry by {t.enteredBy}</dt><dd><ins>{t.text}</ins></dd></div>)}</dl>}
    {e.code === 'VERSION_CONFLICT' && <p>What you typed is still here. Load the latest version, read it, then save again if it still applies.</p>}
    <div className="k-actions">
      {(e.code === 'VERSION_CONFLICT' || e.code === 'NO_RESPONSE' || e.code === 'RECORD_CLOSED' || e.code === 'INVALID_STATE') && onReload && <button type="button" className="k-btn" onClick={onReload}>{e.code === 'NO_RESPONSE' ? 'Check the record' : 'Load latest version'}</button>}
      {['OFFLINE', 'UNAVAILABLE', 'RATE_LIMITED', 'NO_RESPONSE', 'UPLOAD_IN_PROGRESS', 'PROVIDER_OUTCOME_UNKNOWN'].includes(e.code) && onRetry && <button type="button" className="k-btn" onClick={onRetry} disabled={write.wait > 0}>{write.wait > 0 ? `Try again in ${write.wait} s` : 'Try again'}</button>}
    </div>
    {e.requestId && <p className="k-ref">Reference {e.requestId}</p>}
  </div>
}
/** Load failure for a whole screen or region. Never shown as an empty list. */
export function LoadProblem({ error, reload, className }: { error: ApiError; reload: () => void; className?: string }) {
  return <div role="alert" className={cx('k-problem', className)} data-code={error.code}><strong>{error.status === 404 ? 'Not found' : error.status === 403 ? 'Not allowed for your role' : 'Could not load'}</strong><p>{error.message}</p>{![403, 404].includes(error.status) && <div className="k-actions"><button type="button" className="k-btn" onClick={reload}>Try again</button></div>}{error.requestId && <p className="k-ref">Reference {error.requestId}</p>}</div>
}
/** Polite announcement of a confirmed save. */
export const Saved = ({ write, children = 'Saved', className }: { write: Pick<Write, 'state'>; children?: ReactNode; className?: string }) => <span role="status" className={cx('k-saved', className)}>{write.state === 'saved' ? children : write.state === 'saving' ? 'Saving' : ''}</span>

