import { useRef, useState, type ReactNode } from 'react'
import { editableFields, episodeDays, episodeEnd, FIELD_LABEL, fmtDay, fmtDayLong, fmtInstant, isOpen, ownEntry, ROLE_LABEL, statusLabel, today, type Audit, type Case, type CaseView, type Entry } from '../model'
import { ACTION, cx, go, handover, Link, LoadProblem, useActions, useCase, useApp, useMedia, useRead, useScreen } from '../kit'
import { useEntry, type EntryMark } from './drafts'
import { byline, Care, Composer, DocPanel, Documents, Dot, EditFields, Icon, Ident, Pairs, ToolSheet, Why, type Tool } from './parts'
import { useUnder } from './move'
import { admittedBy, dayStamp, dayWord, plural } from './route'

export function CaseScreen({ id }: { id: string }) {
  const v = useCase(id)
  if (v.data) return <CaseView_ view={v.data} reload={v.reload} />
  return <div className="page" data-testid={v.status === 'error' ? 'screen-case' : undefined}>{v.status === 'error' ? <><h1 className="title">Record</h1><LoadProblem error={v.error} reload={v.reload} /><Link to="/dogs" className="btn-quiet">Go to the register</Link></>
    : <div role="status" aria-label="Loading the record" className="case-loading"><p className="soft">Loading the record</p><span className="k-skel" style={{ height: 130 }} /><div><span className="k-skel" style={{ height: 420 }} /><span className="k-skel" style={{ height: 420 }} /></div></div>}</div>
}
type Tab = 'days' | 'record' | 'documents' | 'history'
function CaseView_({ view, reload }: { view: CaseView; reload: () => void }) {
  const { episodes } = view, e = useEntry(view.record, reload), r = e.record, beside = useMedia('(min-width: 1180px)'), { can } = useApp(), h = useScreen(r.name), two = useMedia('(min-width: 1000px)'), phone = useMedia('(max-width: 699px)'), [picked, setTab] = useState<Tab>('days'), [tool, setTool] = useState<Tool | null>(null), [copied, setCopied] = useState(false)
  const tab: Tab = two && picked === 'days' ? 'record' : picked, doc = beside && tool?.t === 'doc' ? tool.media : null, acts = useActions(r), busy = e.write.state === 'saving'
  const copy = async () => { const text = handover(r); try { await navigator.clipboard.writeText(text); setCopied(true) } catch { setTool({ t: 'handover', text }) } }
  const tabs: { id: Tab; label: string; test?: string }[] = [...(two ? [] : [{ id: 'days' as Tab, label: 'Days', test: 'entries-open' }]), { id: 'record', label: 'Record' }, { id: 'documents', label: `Documents (${r.media.length})`, test: 'documents-open' }, ...(can('audit:case') ? [{ id: 'history' as Tab, label: 'History', test: 'history-open' }] : [])]
  const saveRow = <><span className="entry-ok" role="status">{e.savedAt && <span data-testid="entry-saved"><Icon n="tick" size={16} />Saved at {e.savedAt}</span>}</span><button type="button" className={cx('btn save', busy && 'is-saving')} data-testid="entry-save" disabled={!e.ready || busy || e.write.wait > 0} onClick={() => void e.save()}>{busy ? 'Saving' : "Save today's note"}</button></>
  const days = <Days view={{ ...view, record: r }} mark={e.mark} onTool={setTool} composer={e.open && <div className="stop today-stop"><Composer record={r} e={e} foot={!phone && <div className="write-foot">{saveRow}</div>} /></div>} />
  return <div className={cx('case', phone && e.open && 'has-thumb')} data-testid="screen-case">
    <div className="case-top">
      <Link to={isOpen(r) ? '/?stop=' + r.id : '/dogs'} className="back">{isOpen(r) ? 'Back to this stop on the round' : 'Back to the register'}</Link>
      <Ident record={r} as="h1" headRef={h} testid="case-name" status={statusLabel(r)}>{r.status === 'deceased' && <p className="soft">{fmtDayLong(r.deceased?.date)}. {r.deceased?.cause}</p>}{r.status === 'released' && <p className="soft">{fmtDayLong(r.releaseDate)}{r.dropBackBy ? `, dropped back by ${r.dropBackBy}` : ''}</p>}{!isOpen(r) && !r.archivedAt && r.transferStatus !== 'moved-to-ipd' && !can('case:reopen') && <p className="soft">If this was closed by mistake, an administrator can reopen it.</p>}</Ident>
      {episodes.length > 1 && <nav className="episodes" aria-label="Episodes of this animal"><p>Same animal, {plural(episodes.length, 'episode')}</p><ol>{episodes.map(x => <li key={x.id} className={cx(x.id === r.id && 'is-here')}>{x.id === r.id ? <span aria-current="page"><Dot mark={isOpen(x) ? 'day' : 'done'} here /><b>{epName(x)}</b>{epSpan(x)}</span> : <Link to={'/dogs/' + x.id} data-testid="case-link" data-case={x.id}><Dot mark={isOpen(x) ? 'day' : 'done'} /><b>{epName(x)}</b>{epSpan(x)}</Link>}</li>)}</ol></nav>}
      <div className="case-acts" role="group" aria-label={`Actions for ${r.name}`}>{two ? acts.map(a => <button type="button" key={a} data-testid={'action-' + a} onClick={() => setTool({ t: 'action', action: a })}>{ACTION[a].label}</button>) : acts.length > 0 && <button type="button" data-testid="actions-open" onClick={() => setTool({ t: 'actions' })}>Actions</button>}<button type="button" onClick={() => void copy()}>Copy handover note</button><span role="status" className="k-saved">{copied && <><Icon n="tick" size={16} />Copied</>}</span></div>
    </div>
    {!two && <Tabs tabs={tabs} tab={tab} setTab={setTab} />}
    <div className={cx('case-body', doc && 'has-doc')}>
      {(two || tab === 'days') && <section className="case-days" aria-label="Days"><Why record={r} onTool={setTool} />{two && <h2>Days</h2>}{days}</section>}
      {doc ? <DocPanel media={doc} record={r} onTool={setTool} /> : (two || tab !== 'days') && <section className="case-side" aria-label="Record, documents and history">{two && <Tabs tabs={tabs} tab={tab} setTab={setTab} />}<div className="case-panel" key={tab}>{tab === 'record' ? <RecordPanel record={r} reload={reload} /> : tab === 'documents' ? <Documents record={r} reload={reload} onTool={setTool} /> : tab === 'history' ? <History record={r} /> : null}</div></section>}
    </div>
    {phone && e.open && tab === 'days' && <div className="thumb" role="group" aria-label="Save today's note">{saveRow}</div>}
    <ToolSheet tool={doc ? null : tool} setTool={setTool} record={r} reload={reload} onGo={go} />
  </div>
}
const epName = (c: Case) => c.caseType === 'abc' ? `ABC${c.tokenNumber ? `, token ${c.tokenNumber}` : ''}` : 'IPD/OPD'
const epSpan = (c: Case) => ` ${c.admissionDate ? fmtDay(c.admissionDate) : 'Date not recorded'} to ${isOpen(c) ? 'today' : fmtDay(episodeEnd(c))}`
function Tabs({ tabs, tab, setTab }: { tabs: { id: Tab; label: string; test?: string }[]; tab: Tab; setTab: (t: Tab) => void }) {
  const box = useRef<HTMLDivElement>(null); useUnder(box, '[aria-pressed=true]')
  return <div ref={box} className="tabs under" role="group" aria-label="Parts of the record">{tabs.map(t => <button type="button" key={t.id} aria-pressed={t.id === tab} data-testid={t.test} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
}

/* ── The animal's own route: one station per day, today first ── */
function Days({ view, mark, composer, onTool }: { view: CaseView; mark: EntryMark; composer: ReactNode; onTool: (t: Tool) => void }) {
  const { record: r, episodes } = view, { can } = useApp(), [all, setAll] = useState(false), open = isOpen(r), fix = can('case:correct') && !r.archivedAt
  const own = r.treatments.filter(t => !t.origin && t.date), carried = r.treatments.filter(t => t.origin).sort(byDate), undated = r.treatments.filter(t => !t.date && !t.origin), abc = episodes.find(x => x.id === r.transferLink?.id)
  const days = [...new Set([...episodeDays(r), ...own.map(t => t.date!)])].filter(d => !(open && d === today())).sort().reverse(), LIMIT = 10, shown = all || days.length <= LIMIT + 2 ? days : days.slice(0, LIMIT)
  const entry = (t: Entry, day: string) => <li key={t.key} className={cx('st is-done', t.origin && t === carried.at(-1) && 'is-last')}><Dot mark="done" /><div className="day"><h3>{t.date ? dayWord(t.date) : 'Undated'}<span>{byline(t)}</span>{fix && t.date && !(open && t.date === today()) && <button type="button" className="btn-text" data-testid="correct-entry" onClick={() => onTool({ t: 'entry', day, entry: t })}>Correct<span className="sr"> entry for {t.date ? dayWord(t.date) : 'an undated note'}</span></button>}</h3><p>{t.text}</p>{t.lateEntry ? <p className="amend">Added later{t.correctedBy ? ` by ${t.correctedBy}` : ''}, {fmtInstant(t.correctedAt)}</p> : t.correctedBy && <p className="amend">Corrected by {t.correctedBy}, {fmtInstant(t.correctedAt)}{can('audit:case') ? '. The earlier wording is in History.' : ''}</p>}</div></li>
  return <ol className="route day-route">
    {open ? <li className="st is-here is-open"><Dot mark={mark} here />{composer}</li>
      : <li className="st st-junction"><Dot mark="end" /><div className="day"><h3>{r.transferStatus === 'moved-to-ipd' ? 'Moved to IPD' : statusLabel(r)}<span>{dayStamp(episodeEnd(r))}</span></h3>{r.transferLink && r.transferStatus === 'moved-to-ipd' && <p><Link to={'/dogs/' + r.transferLink.id} data-testid="case-link" data-case={r.transferLink.id}>Open the IPD episode</Link></p>}</div></li>}
    {shown.map(d => { const t = ownEntry(r, d); return t ? entry(t, d) : <li key={d} className="st is-gap"><Dot mark="gap" /><div className="day"><h3>{dayWord(d)}<span>No entry</span>{fix && <button type="button" className="btn-text" onClick={() => onTool({ t: 'late', day: d })}>Add late entry<span className="sr"> for {dayWord(d)}</span></button>}</h3></div></li> })}
    {shown.length < days.length && <li className="st is-done is-fold"><button type="button" onClick={() => setAll(true)}><Dot mark="done" /><span className="st-text"><strong>Show {days.length - shown.length} earlier days</strong><span>Back to {r.admissionDate ? fmtDay(r.admissionDate) : 'the first entry'}</span></span><Icon n="down" /></button></li>}
    <li className={cx('st st-junction', !carried.length && 'is-last')}><Dot mark="end" /><div className="day"><h3>{r.transferStatus === 'moved-from-abc' ? 'Moved from ABC to IPD' : 'Admitted'}<span>{r.admissionDate ? dayStamp(r.admissionDate) : 'date not recorded'}{admittedBy(r)}</span></h3>{carried.length > 0 && <p>The entries below were written in the ABC episode{abc?.tokenNumber ? `, token ${abc.tokenNumber}` : ''}.</p>}</div></li>
    {carried.map(t => entry(t, t.date ?? ''))}
    {undated.length > 0 && <li className="st-loose"><h3>Without a date</h3>{undated.map(t => <div className="day" key={t.key}><h3>{t.enteredBy || 'Author not recorded'}</h3><p>{t.text}</p></div>)}<p className="soft">This note came from an older record that kept no date, so it is not placed on the line.</p></li>}
  </ol>
}
const byDate = (a: Entry, b: Entry) => (b.date ?? '').localeCompare(a.date ?? '')

/* ── Everything recorded about the animal ── */
const SECTIONS: { title: string; fields: string[] }[] = [
  { title: 'Condition', fields: ['severity', 'generalCondition', 'health', 'prescription', 'remarks', 'surgeryTime'] },
  { title: 'Blood test and vaccination', fields: ['bloodTest', 'vaccination', 'vaccinationDate'] },
  { title: 'Identity', fields: ['name', 'tokenNumber', 'age', 'gender', 'identificationMark', 'microchipped', 'microchipNumber'] },
  { title: 'Location and return', fields: ['kennelCluster', 'dropBackBy', 'releaseDate'] },
  { title: 'Arrival', fields: ['admissionDate', 'pickupLocality', 'pickupBy', 'pickupCabDriver', 'reporter', 'feederName', 'feederContact', 'transferredFromKennel'] },
]
function RecordPanel({ record: r, reload }: { record: Case; reload: () => void }) {
  const { role } = useApp(), [edit, setEdit] = useState<string | null>(null), may = role ? editableFields(role) : []
  const fit = (fs: string[]) => fs.filter(f => !(f === 'tokenNumber' && r.caseType !== 'abc') && !(f === 'transferredFromKennel' && !r.transferredFromKennel) && !(f === 'releaseDate' && !r.releaseDate) && !(f === 'microchipNumber' && !r.microchipped) && !(f === 'vaccinationDate' && !r.vaccination.known))
  return <div className="record"><section><h3>Care times</h3><Care record={r} reload={reload} /></section>
    {SECTIONS.map(s => { const fields = fit(s.fields), can = isOpen(r) && fields.some(f => may.includes(f)); return <section key={s.title}><h3>{s.title}{can && edit !== s.title && <button type="button" className="btn-text" onClick={() => setEdit(s.title)}>Edit<span className="sr"> {s.title.toLowerCase()}</span></button>}</h3>{edit === s.title ? <EditFields record={r} fields={s.fields.filter(f => f !== 'tokenNumber' || r.caseType === 'abc')} onDone={() => setEdit(null)} onCancel={() => setEdit(null)} reload={reload} /> : <Pairs record={r} fields={fields} />}</section> })}
    {r.closureHistory.length > 0 && <section><h3>Earlier closures</h3><ul className="plain-list">{r.closureHistory.map(c => <li key={c.at}>{c.kind}. Reopened {fmtInstant(c.at)}{c.reopenedBy ? ` by ${c.reopenedBy}` : ''}: {c.reopenedReason}</li>)}</ul></section>}</div>
}
/** The animal's audit trail, newest first, a page at a time. */
function History({ record }: { record: Case }) {
  const [page, setPage] = useState(1), read = useRead(a => a.history(record.id, page), [record.id, record.version, page])
  if (read.status === 'error') return <LoadProblem error={read.error} reload={read.reload} />
  if (!read.data) return <p className="soft" role="status">Reading the history</p>
  const { items, pages } = read.data
  return <div data-testid="history" className="ledger">{!items.length && <p className="soft">Nothing is recorded in the history of {record.name}.</p>}<ol>{items.map(a => <Event key={a.id} a={a} />)}</ol>
    {pages > 1 && <div className="pager"><button type="button" className="btn-quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button><span>Page {page} of {pages}</span><button type="button" className="btn-quiet" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</button></div>}</div>
}
export const Event = ({ a }: { a: Audit }) => <li><h3>{a.operation}<span>{a.actor}{a.role ? `, ${ROLE_LABEL[a.role].toLowerCase()}` : ''}, {fmtInstant(a.at)}</span></h3>{a.changes.map((c, i) => <p key={i} className="change">{c.redacted ? `${FIELD_LABEL[c.field] ?? c.field} changed. The value is not kept here because it is personal or secret.` : <><span>{FIELD_LABEL[c.field] ?? c.field}</span>{c.from != null && <del>{c.from}</del>}{c.to != null && <ins>{c.to}</ins>}</>}</p>)}{a.reason && <p className="reason">Reason: {a.reason}</p>}</li>
