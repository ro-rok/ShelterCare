import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, dayOf, display, DOC_LABEL, editableFields, episodeEnd, FIELD_LABEL, fmtDayLong, fmtInstant, fmtTime, isDaySix, isOpen, missingDays, ownEntry, today, type Case, type DocField, type Entry, type MediaRef } from '../model'
import { ACTION, ActionForm, bring, CaseInput, CorrectEntryForm, cx, DetachForm, Dialog, DocView, Field, fmtSize, Link, Portrait, Problem, UploadForm, Uploading, useActions, useCaseEdit, useApp, useRead, useUpload, useWrite, type Action } from '../kit'
import { followOwnChange, type EntryState } from './drafts'
import { admittedBy, dayStamp, dayWord, kind, person, place, reasons, type ReasonKind } from './route'

const PATHS: Record<string, string> = { tick: 'M5 12.5 10 17.5 19 7', next: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', close: 'M6 6l12 12M18 6 6 18', more: 'M4 7h16M4 12h16M4 17h16' }
export const Icon = ({ n, size = 18 }: { n: keyof typeof PATHS & string; size?: number }) => <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>

export type Mark = 'unsure' | 'done' | 'wait' | 'gap' | 'end' | 'day'
/** A station on the line. Always sits beside words that say the same thing. */
export const Dot = ({ mark, here }: { mark: Mark; here?: boolean }) => <span className={cx('dot', 'dot-' + mark, here && 'dot-here')} aria-hidden>{mark === 'done' ? <Icon n="tick" size={12} /> : mark === 'unsure' && '?'}</span>

/* ── Who is in front of me ── */
export function Ident({ record, as: H = 'h2', id, headRef, testid, status, children }: { record: Case; status?: string; as?: 'h1' | 'h2'; id?: string; headRef?: React.Ref<HTMLHeadingElement>; testid?: string; children?: ReactNode }) {
  return <header className="ident">
    <div className="ident-pic"><Portrait record={record} view="body" title={`${record.name}: ${record.identificationMark ?? 'no identifying mark recorded'}`} /></div>
    <div className="ident-text">
      <H className="animal" id={id} ref={headRef} data-testid={testid} tabIndex={-1}>{record.name}</H>
      <p className="ident-mark"><span className="sr">Identifying mark: </span>{record.identificationMark ?? 'No identifying mark recorded'}</p>
      <p className="ident-line">{status && <strong data-testid="case-status">{status}</strong>}<span>{person(record)}</span><span>{kind(record)}</span><span>{place(record)}</span></p>
      {children}
    </div>
  </header>
}

/* ── What matters now, each with the action that answers it ── */
export function Why({ record, onTool, line, title = 'What needs attention' }: { record: Case; onTool: (t: Tool) => void; line?: boolean; title?: string }) {
  const { role, can } = useApp(), rs = reasons(record).filter(r => r.kind !== 'entry'), acts = useActions(record)
  if (!rs.length) return null
  const answer: Partial<Record<ReasonKind, [string, Tool]>> = {
    ...(acts.includes('transfer') && { 'day-six': ['Assess', { t: 'action', action: 'transfer' }] }),
    ...(role !== 'paravet' && isOpen(record) && { blood: ['Add report', { t: 'file', field: 'bloodTest.reports' }] }),
    ...(can('case:correct') && { missed: ['Add late entry', { t: 'late' }] }),
  }
  // On a phone the reasons read as one sentence, so the writing box stays in view.
  if (line) { const can = rs.filter(r => answer[r.kind]); return <section className="why why-line" aria-label={title}><p>{rs.map((r, i) => <span key={r.kind}><strong>{i ? r.label.toLowerCase() : r.label}</strong> ({r.brief}){i < rs.length - 1 ? ', ' : ''}</span>)}</p>
    {can.length > 0 && <div>{can.map(r => <button key={r.kind} type="button" className="btn-text" onClick={() => onTool(answer[r.kind]![1])}>{answer[r.kind]![0]}<span className="sr"> for {record.name}: {r.label}</span></button>)}</div>}</section> }
  return <section className="why" aria-label={title}>
    <ul>{rs.map(r => <li key={r.kind}><p><strong>{r.label}</strong>{r.detail && <> {r.detail}</>}</p>{answer[r.kind] && <button type="button" className="btn-quiet" onClick={() => onTool(answer[r.kind]![1])}>{answer[r.kind]![0]}<span className="sr"> for {record.name}: {r.label}</span></button>}</li>)}</ul>
  </section>
}

/* ── The two days before today, nearest day last, so it sits above the writing box ── */
export function byline(e: Entry) { return `${e.enteredBy}${e.enteredAt && dayOf(e.enteredAt) === e.date ? `, ${fmtTime(e.enteredAt)}` : ''}` }
/** Newest first. With no `show`, it fills the height the stop has to spare and links to the rest. On a phone: the last day, and the last written note if that day has none. */
export function Notes({ record: r, onTool, show, phone }: { record: Case; onTool: (t: Tool) => void; show?: number; phone?: boolean }) {
  const { can } = useApp(), ref = useRef<HTMLDivElement>(null), [fit, setFit] = useState(99)
  const on = (d: string) => ownEntry(r, d) ?? r.treatments.find(t => t.date === d), first = r.treatments.map(t => t.date).filter((d): d is string => !!d).concat(r.admissionDate || []).sort()[0] ?? today()
  const days: string[] = []; for (let d = addDays(today(), -1); d >= first && days.length < 40; d = addDays(d, -1)) if ((r.admissionDate && d >= r.admissionDate) || on(d)) days.push(d)
  const past = r.treatments.filter(t => t.date !== today()).length, list = phone ? days.filter((d, i) => !i || d === days.find(on)).slice(0, 2) : show ? days.slice(0, show) : days
  const seen = phone || show ? list.length : fit, rest = past > list.slice(0, seen).filter(on).length, end = !phone && list.length === days.length && !rest
  useLayoutEffect(() => {
    const el = ref.current, box = el?.closest('.stop-main'); if (!el || !box || phone || show) return
    const measure = () => { const top = el.getBoundingClientRect().top, room = box.getBoundingClientRect().bottom - (top + box.scrollTop) - 8, kids = [...el.children] as HTMLElement[]; let n = 0
      for (const [i, k] of kids.entries()) if (k.getBoundingClientRect().bottom - top <= room - (i < kids.length - 1 ? 40 : 0)) n = i + 1; else break
      n = Math.max(1, n); el.style.maxHeight = kids[n - 1].getBoundingClientRect().bottom - top + 'px'; kids.forEach((k, i) => { k.style.visibility = i < n ? '' : 'hidden' }); setFit(n) }
    const o = new ResizeObserver(measure); o.observe(box); measure(); return () => o.disconnect()
  }, [r, phone, show])
  const all = <Link to={'/dogs/' + r.id} className="notes-all">All {r.treatments.length} notes<span className="sr"> for {r.name}</span></Link>
  if (!days.length) return <section className="notes" aria-label="Earlier notes"><p className="soft">{r.admissionDate === today() ? `Admitted today${admittedBy(r)}. ` : ''}There are no earlier notes.</p></section>
  return <section className="notes" aria-label="Earlier notes"><div className="notes-list" ref={ref}>{list.map((d, i) => { const e = on(d)
    return <div className={cx('note', !e && 'is-gap')} key={d}><h3>{dayWord(d)}{e ? <span>{byline(e)}</span> : <span>No entry</span>}{phone ? !i && rest && all : e && !e.origin && can('case:correct') && <button type="button" className="btn-text" data-testid="correct-entry" onClick={() => onTool({ t: 'entry', day: d, entry: e })}>Correct<span className="sr"> entry for {dayWord(d)}</span></button>}</h3>{e && <p>{e.text}</p>}</div> })}
    {end && r.admissionDate && <p className="notes-end">Admitted {dayStamp(r.admissionDate)}{admittedBy(r)}</p>}</div>{!phone && rest && all}</section>
}

/* ── Writing today's note ── */
export function Composer({ e, foot, rows = 3, id = 'today' }: { record: Case; e: EntryState; foot?: ReactNode; rows?: number; id?: string }) {
  const left = 4000 - e.text.length, err = e.write.error?.details.fields?.text, box = useRef<HTMLElement>(null)
  // On a phone the message can open below the fold, so bring it into view.
  useEffect(() => { if (e.write.error) bring(box.current?.querySelector('.k-problem'), 'nearest', 'smooth') }, [e.write.error])
  if (!e.open) return null
  return <section ref={box} className={cx('write', e.mark === 'wait' && 'is-waiting')} aria-label="Today's note">
    <div className="write-head"><label htmlFor={id}>Today<span>{dayStamp(today())}</span></label><span className="write-state"><Dot mark={e.mark} />{e.write.state === 'saving' ? 'Saving' : e.unsure ? 'Not confirmed' : e.existing ? (e.dirty ? 'Edits not saved' : byline(e.existing)) : e.ready ? 'Not saved yet' : 'No entry today'}</span></div>
    <textarea id={id} data-testid="entry-input" rows={rows} maxLength={4000} value={e.text} onChange={x => e.setText(x.target.value)} aria-invalid={!!err || undefined} aria-describedby={cx(err && id + '-e', left < 200 && id + '-n') || undefined}
      onKeyDown={x => { if (x.key === 'Enter' && (x.metaKey || x.ctrlKey) && e.ready) { x.preventDefault(); void e.save() } }} />
    {err && <p className="k-error" id={id + '-e'}>{err}</p>}{left < 200 && <p className="soft" id={id + '-n'}>{left} characters left</p>}
    {e.crossed && <div className="crossed" role="status"><strong>{e.crossed.enteredBy} already wrote today&apos;s note</strong><p>{e.crossed.text}</p><p>Saving yours replaces it. Add their words to your note if both apply.</p></div>}
    {e.write.error?.code !== 'VALIDATION_FAILED' && <Problem write={e.write} opened={e.base} onReload={() => void e.check()} onRetry={e.write.error?.code === 'NO_RESPONSE' ? undefined : () => void (e.unsure ? e.check() : e.save())} />}
    {foot}
  </section>
}

/* ── Feeding and drip: the time is filled in, one press saves it ── */
export function Care({ record, reload }: { record: Case; reload: () => void }) {
  return <section className="care" aria-label="Care times"><CareTime record={record} reload={reload} field="lastFeedingTime" name="Last fed" verb="feeding time" /><CareTime record={record} reload={reload} field="lastDripTime" name="Last drip" verb="drip time" /></section>
}
const when = (iso?: string) => !iso ? 'Not recorded' : `${dayWord(dayOf(iso))}, ${fmtTime(iso)}`
function CareTime({ record, reload, field, name, verb }: { record: Case; reload: () => void; field: 'lastFeedingTime' | 'lastDripTime'; name: string; verb: string }) {
  const { api, can } = useApp(), w = useWrite(), [at, setAt] = useState<string | null>(null), ref = useRef<HTMLButtonElement>(null), may = can('case:update') && record.status === 'active' && record.transferStatus !== 'moved-to-ipd' && !record.archivedAt
  const save = async () => { if (await w.run(a => a.updateCase(record.id, record.version, { [field]: at! }))) { await followOwnChange(api, record); setAt(null); reload(); setTimeout(() => ref.current?.focus(), 0) } }
  return <div className="care-row"><p><span>{name}</span><strong>{when(record[field])}</strong>{w.state === 'saved' && !at && <em role="status">Saved</em>}</p>
    {may && !at && <button ref={ref} type="button" className="btn-quiet" onClick={() => { w.reset(); setAt(new Date().toISOString()) }}>Record<span className="sr"> {verb}</span></button>}
    {at && <div className="care-edit"><CaseInput name={field} label={name} hint="Shelter time. Change it if needed." draft={{ [field]: at }} set={p => setAt((p[field] as string) ?? at)} error={w.error?.details.fields?.[field]} /><div className="k-actions"><button type="button" className="btn" disabled={w.state === 'saving'} onClick={() => void save()}>{w.state === 'saving' ? 'Saving' : 'Save time'}</button><button type="button" className="btn-quiet" onClick={() => { setAt(null); w.reset() }}>Cancel</button></div>{w.error?.code !== 'VALIDATION_FAILED' && <Problem write={w} opened={record} onReload={() => { w.reset(); reload() }} onRetry={() => void save()} />}</div>}</div>
}

/* ── Label and value pairs ── */
export function Pairs({ record, fields }: { record: Case; fields: string[] }) {
  const has = fields.filter(f => display(record, f) !== 'Not recorded'), none = fields.filter(f => !has.includes(f))
  return <>{has.length > 0 && <dl className="pairs">{has.map(f => <div key={f}><dt>{FIELD_LABEL[f]}</dt><dd>{f === 'caseType' ? kind(record) : display(record, f)}</dd></div>)}</dl>}{none.length > 0 && <p className="soft none">Not recorded: {none.map(f => FIELD_LABEL[f].toLowerCase()).join(', ')}.</p>}</>
}
export function EditFields({ record, fields, onDone, onCancel, reload }: { record: Case; fields: string[]; onDone: () => void; onCancel: () => void; reload: () => void }) {
  const { api, role } = useApp(), e = useCaseEdit(record, reload), mine = fields.filter(e.allowed), others = fields.filter(f => !e.allowed(f) && editableFields('doctor').includes(f)), busy = e.write.state === 'saving'
  const go = async () => { if (await e.save()) { await followOwnChange(api, record); reload(); onDone() } }
  return <form className="k-form edit" noValidate onSubmit={x => { x.preventDefault(); void go() }}>{mine.filter(f => f !== 'microchipNumber' || e.draft.microchipped).map(f => <CaseInput key={f} name={f} draft={e.draft} set={e.set} error={e.errors[f]} />)}
    {role === 'paravet' && others.length > 0 && <p className="soft">A doctor changes: {others.map(f => FIELD_LABEL[f].toLowerCase()).join(', ')}.</p>}
    <Problem write={e.write} opened={record} onReload={e.check} onRetry={() => void go()} />
    <div className="k-actions"><button className="btn" disabled={!e.dirty || busy}>{busy ? 'Saving' : 'Save changes'}</button><button type="button" className="btn-quiet" onClick={() => { e.discard(); onCancel() }}>Cancel</button></div></form>
}

/* ── Documents ── */
/** After this person's own upload or removal, their unsaved note moves to the new version of the record. */
export function useOwnChange(record: Case, reload: () => void) {
  const { api } = useApp()
  return () => { void followOwnChange(api, record).then(reload) }
}
export function Documents({ record: r, reload, onTool }: { record: Case; reload: () => void; onTool: (t: Tool) => void }) {
  const { can } = useApp(), [adding, setAdding] = useState(false), changed = useOwnChange(r, reload)
  return <div data-testid="documents" className="docs">
    {!r.media.length && <p className="soft">There are no documents for {r.name} yet.</p>}
    <ul>{r.media.map(m => <DocRow key={m.field + m.value} media={m} onTool={onTool} />)}</ul>
    {can('media:upload') && isOpen(r) && (adding ? <div className="docs-add"><h3>Add a document</h3><UploadForm record={r} onDone={changed} /><button type="button" className="btn-text" onClick={() => setAdding(false)}>Close upload</button></div> : <button type="button" className="btn-quiet" data-testid="upload-open" onClick={() => setAdding(true)}>Add a document</button>)}
  </div>
}
function DocRow({ media, onTool }: { media: MediaRef; onTool: (t: Tool) => void }) {
  const { can } = useApp(), info = useRead(a => a.documentInfo(media), [media.value]), d = info.data, legacy = !media.value.startsWith('doc:'), off = d && d.state !== 'available'
  return <li className={off ? 'is-off' : undefined}><div><strong>{DOC_LABEL[media.field]}</strong><span className="file">{d?.name || media.filename}</span>
    <span className="soft">{info.status === 'loading' ? 'Reading details' : info.status === 'error' ? info.error.message : legacy ? 'Saved before documents were protected.' : off ? 'This upload is not confirmed, so it cannot be opened.' : `${d!.uploadedBy}, ${fmtInstant(d!.uploadedAt)}. ${fmtSize(d!.size)}`}</span></div>
    {!off && <button type="button" className="btn-quiet" data-testid="doc-open" data-doc={media.value} onClick={() => onTool({ t: 'doc', media })}>Open<span className="sr"> {d?.name || media.filename || DOC_LABEL[media.field]}</span></button>}
    {legacy && can('document:detach') && <button type="button" className="btn-quiet" data-testid="doc-detach" onClick={() => onTool({ t: 'detach', media })}>Detach<span className="sr"> {media.filename ?? DOC_LABEL[media.field]}</span></button>}</li>
}
function DocOpen({ media, record, onTool }: { media: MediaRef; record: Case; onTool: (t: Tool) => void }) {
  const { can } = useApp()
  return <DocView media={media} record={record} className="docview">{can('document:detach') && <div><button type="button" className="btn-quiet" data-testid="doc-detach" onClick={() => onTool({ t: 'detach', media })}>Detach from {record.name}</button></div>}</DocView>
}
/** On a wide screen a document opens beside the record, so the animal stays in view. */
export function DocPanel({ media, record, onTool }: { media: MediaRef; record: Case; onTool: (t: Tool | null) => void }) {
  const h = useRef<HTMLHeadingElement>(null)
  const close = () => { onTool(null); setTimeout(() => (document.querySelector<HTMLElement>(`[data-doc="${CSS.escape(media.value)}"]`) ?? document.querySelector<HTMLElement>('[data-docs]'))?.focus(), 0) }
  const closing = useRef(close)
  useEffect(() => { closing.current = close })
  useEffect(() => { const t = setTimeout(() => h.current?.focus({ preventScroll: true }), 0), key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closing.current() }; addEventListener('keydown', key); return () => { clearTimeout(t); removeEventListener('keydown', key) } }, [media.value])
  return <section className="docpanel" aria-label={`${DOC_LABEL[media.field]} of ${record.name}`}><header><h2 ref={h} tabIndex={-1}>{DOC_LABEL[media.field]}</h2><button type="button" className="btn-quiet" onClick={close}>Close document</button></header><DocOpen media={media} record={record} onTool={onTool} /></section>
}
/** One kind of file, for the stop. The full record offers every kind. */
function AddFile({ record, field, onDone, reload }: { record: Case; field: DocField; onDone: () => void; reload: () => void }) {
  const { sample } = useApp(), changed = useOwnChange(record, reload), up = useUpload(record, changed), pdf = field === 'bloodTest.reports' || field === 'prescriptionPdfs', busy = up.write.state === 'saving', done = up.write.state === 'saved'
  return <div className="k-form"><p className="k-lead">{pdf ? `The report is stored with ${record.name}'s record.` : `The photo is stored with ${record.name}'s record.`}</p>
    <Field label={pdf ? 'Report file' : 'Photo'} hint={pdf ? 'PDF, up to 3 MB' : 'JPEG, PNG, GIF or WebP, up to 3 MB'} error={up.bad}><input type="file" accept={pdf ? 'application/pdf' : 'image/jpeg,image/png,image/gif,image/webp'} disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void up.send(f, field); e.target.value = '' }} /></Field>
    {busy && <Uploading />}
    <Problem write={up.write} onRetry={up.retry} />{done && <p role="status" className="k-saved">Upload confirmed</p>}
    <div className="k-actions">{done ? <button type="button" className="btn" onClick={onDone}>Done</button> : sample && <button type="button" className="btn-quiet" disabled={busy} onClick={() => void up.send(sample(pdf ? 'pdf' : 'image'), field)}>Use a sample {pdf ? 'report' : 'photo'}</button>}</div></div>
}

/* ── Everything that can be done without leaving the stop, in one sheet ── */
export type Tool = { t: 'action'; action: Action } | { t: 'actions' } | { t: 'file'; field: DocField } | { t: 'documents' } | { t: 'doc'; media: MediaRef } | { t: 'detach'; media: MediaRef } | { t: 'fields'; title: string; fields: string[] } | { t: 'entry'; day: string; entry?: Entry } | { t: 'late'; day?: string } | { t: 'handover'; text: string }
interface SheetProps { tool: Tool | null; setTool: (t: Tool | null) => void; reload: () => void; onGo: (to: string) => void }
export const ToolSheet = ({ record, ...p }: SheetProps & { record?: Case }) => record ? <OpenSheet record={record} {...p} /> : null
function OpenSheet({ tool, setTool, record, reload, onGo }: SheetProps & { record: Case }) {
  const acts = useActions(record), close = () => setTool(null)
  const gaps = missingDays(record), t = tool, after = useOwnChange(record, reload)
  const title = !t ? '' : t.t === 'action' ? ACTION[t.action].label : t.t === 'actions' ? 'Actions' : t.t === 'file' ? `Add a ${DOC_LABEL[t.field].toLowerCase()}` : t.t === 'documents' ? 'Documents' : t.t === 'doc' ? DOC_LABEL[t.media.field] : t.t === 'detach' ? 'Detach a document' : t.t === 'fields' ? t.title : t.t === 'entry' ? (t.entry ? 'Correct an entry' : 'Add a late entry') : t.t === 'late' ? 'Add a late entry' : 'Handover note'
  return <Dialog open={!!t} onClose={close} title={title} className={cx('sheet', t?.t === 'doc' && 'sheet-wide')}>
    <p className="sheet-id"><Portrait record={record} /><span><strong className="animal-s">{record.name}</strong>{record.identificationMark ?? 'No identifying mark recorded'}</span></p>
    {t?.t === 'action' && <ActionForm action={t.action} record={record} onCancel={close} onReload={after} onDone={r => { close(); if (r.goTo) onGo(r.goTo) }} />}
    {t?.t === 'actions' && <ul className="action-list">{acts.map(a => <li key={a}><button type="button" data-testid={'action-' + a} onClick={() => setTool({ t: 'action', action: a })}><strong>{ACTION[a].label}</strong><span>{ACTION[a].summary}</span></button></li>)}</ul>}
    {t?.t === 'file' && <AddFile record={record} field={t.field} onDone={close} reload={reload} />}
    {t?.t === 'documents' && <Documents record={record} reload={reload} onTool={setTool} />}
    {t?.t === 'doc' && <DocOpen media={t.media} record={record} onTool={setTool} />}
    {t?.t === 'detach' && <DetachForm record={record} media={t.media} onDone={close} onCancel={close} onReload={after} />}
    {t?.t === 'fields' && <EditFields record={record} fields={t.fields} onDone={close} onCancel={close} reload={reload} />}
    {t?.t === 'entry' && <CorrectEntryForm record={record} day={t.day} entry={t.entry} onDone={close} onCancel={close} onReload={after} />}
    {t?.t === 'late' && <>{gaps.length > 1 && <Field label="Which day"><select value={t.day ?? gaps.at(-1)} onChange={e => setTool({ t: 'late', day: e.target.value })}>{[...gaps].reverse().map(d => <option key={d} value={d}>{fmtDayLong(d)}</option>)}</select></Field>}{gaps.length ? <CorrectEntryForm key={t.day ?? gaps.at(-1)} record={record} day={t.day ?? gaps.at(-1)!} onDone={close} onCancel={close} onReload={after} /> : <p>Every earlier day has an entry.</p>}</>}
    {t?.t === 'handover' && <Field label="Copy this text" hint="It leaves out feeder and reporter details."><textarea rows={7} readOnly value={t.text} onFocus={e => e.target.select()} /></Field>}
  </Dialog>
}

/** The tools a role may use at the stop. */
export function StopTools({ record, onTool }: { record: Case; onTool: (t: Tool) => void }) {
  const { can } = useApp(), acts = useActions(record)
  return <div className="tools" role="group" aria-label={'Actions'}>
    {can('media:upload') && isOpen(record) && <button type="button" onClick={() => onTool({ t: 'file', field: 'photos' })}>Add photo</button>}
    <button type="button" data-docs onClick={() => onTool({ t: 'documents' })}>Documents ({record.media.length})</button>
    {can('case:update') && isOpen(record) && <button type="button" onClick={() => onTool({ t: 'fields', title: 'Edit location', fields: ['kennelCluster', 'pickupLocality'] })}>Edit location</button>}
    {acts.includes('transfer') && !isDaySix(record) && <button type="button" data-testid="action-transfer" onClick={() => onTool({ t: 'action', action: 'transfer' })}>Move to IPD</button>}
    {acts.includes('correct') && <button type="button" data-testid="action-correct" onClick={() => onTool({ t: 'action', action: 'correct' })}>Correct record</button>}
    <Link to={'/dogs/' + record.id} data-testid="case-link" data-case={record.id}>Full record<Icon n="next" size={14} /></Link>
  </div>
}
export const closedOn = (c: Case) => dayStamp(episodeEnd(c))
