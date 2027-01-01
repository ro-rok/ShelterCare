import { useEffect, useRef, useState } from 'react'
import { CONDITIONS, dayNumber, downloadCsv, fmtDay, isOpen, statusLabel, today, type Case, type CaseQuery } from '../model'
import { cx, Dialog, go, Link, LoadProblem, Portrait, useApp, useMedia, useRead, useRoute, useScreen } from '../kit'
import { useRearrange } from './move'
import { Icon } from './parts'
import { dayWord, person, plural } from './route'

const KEYS = ['caseType', 'status', 'severity', 'condition', 'vaccination', 'from', 'to'] as const
const NAMES: Record<string, string> = { caseType: 'Type', status: 'Status', severity: 'Severity', condition: 'Condition', vaccination: 'Vaccination', from: 'Admitted from', to: 'Admitted to' }
const OPTIONS: Record<string, [string, string][]> = {
  caseType: [['abc', 'ABC'], ['ipd-opd', 'IPD/OPD']], status: [['active', 'Active'], ['released', 'Released'], ['deceased', 'Deceased'], ['moved-to-ipd', 'Moved to IPD']],
  severity: [['High', 'High'], ['Moderate', 'Moderate'], ['Low', 'Low']], condition: CONDITIONS.map(c => [c, c]), vaccination: [['known', 'Known'], ['unknown', 'Not known']],
}
const SORTS: [string, string][] = [['admissionDate.desc', 'Newest admission'], ['admissionDate.asc', 'Oldest admission'], ['name.asc', 'Name'], ['severity.desc', 'High severity first']]
export function Register() {
  const { query, path } = useRoute(), h = useScreen('Register'), { can } = useApp(), roomy = useMedia('(min-width: 1000px)'), [sheet, setSheet] = useState(false), at = useRef<HTMLDivElement>(null), [q, setQ] = useState(query.get('q') ?? '')
  const get = (k: string) => query.get(k) ?? '', page = Number(get('page')) || 1, [sort, order] = (get('sort') || SORTS[0][0]).split('.')
  const put = (p: Record<string, string>) => { const n = new URLSearchParams(query); for (const [k, v] of Object.entries({ page: '', ...p })) if (v) n.set(k, v); else n.delete(k); go(path + (n.size ? '?' + n : ''), true) }
  useEffect(() => { if (q === get('q')) return; const t = setTimeout(() => put({ q }), 280); return () => clearTimeout(t) }, [q])
  const ask = { q: get('q'), ...Object.fromEntries(KEYS.map(k => [k, get(k)])), sort, order, page } as CaseQuery
  const list = useRead(a => a.listCases(ask), [ask], { live: true }), active = KEYS.filter(k => get(k)), d = list.data, rows = useRef<HTMLUListElement>(null)
  useRearrange(rows, d?.items.map(c => c.id).join() ?? '')
  const control = (k: string) => <div className="k-field" key={k}><label htmlFor={'f-' + k}>{NAMES[k]}</label>{OPTIONS[k] ? <select id={'f-' + k} data-testid={k === 'status' ? 'filter-status' : undefined} value={get(k)} onChange={e => put({ [k]: e.target.value })}><option value="">Any</option>{OPTIONS[k].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select> : <input id={'f-' + k} type="date" max={today()} value={get(k)} onChange={e => put({ [k]: e.target.value })} />}</div>
  const filters = <div className="filters">{KEYS.map(control)}</div>, done = <div className="k-actions"><button type="button" className="btn" onClick={() => setSheet(false)}>Show {d ? plural(d.total, 'record') : 'records'}</button></div>, clear = () => { setQ(''); go(path, true) }
  const word = (k: string) => OPTIONS[k] ? OPTIONS[k].find(([v]) => v === get(k))?.[1] ?? get(k) : fmtDay(get(k))
  const say = (k: string) => k === 'caseType' ? `${word(k)} episodes` : k === 'severity' ? `${word(k)} severity` : k === 'vaccination' ? `Vaccination ${word(k).toLowerCase()}` : k === 'from' ? `Admitted from ${word(k)}` : k === 'to' ? `Admitted up to ${word(k)}` : word(k)
  // The panel closes on Escape or a press outside it.
  useEffect(() => { if (!sheet || !roomy) return; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSheet(false); at.current?.querySelector('button')?.focus() } }, out = (e: PointerEvent) => { if (!at.current?.contains(e.target as Node)) setSheet(false) }; addEventListener('keydown', key); addEventListener('pointerdown', out); return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', out) } }, [sheet, roomy])
  return <div className="page register" data-testid="screen-register">
    <div className="page-head"><h1 className="title" ref={h}>Register</h1><p>{d ? <>Showing {d.items.length ? `${(d.page - 1) * d.pageSize + 1} to ${(d.page - 1) * d.pageSize + d.items.length}` : '0'} of {plural(d.total, 'record')}</> : 'Loading records'}</p>{can('case:admit') && <Link to="/admit" className="btn-quiet">Admit an animal</Link>}</div>
    <div className="find"><div className="k-field find-q"><label htmlFor="q">Name or pickup locality</label><input id="q" type="search" data-testid="q" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="k-field"><label htmlFor="sort">Order</label><select id="sort" value={`${sort}.${order}`} onChange={e => put({ sort: e.target.value })}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <div className="filter-at" ref={at}><button type="button" className="btn-quiet" data-testid="filters-open" aria-expanded={roomy ? sheet : undefined} onClick={() => setSheet(!sheet)}>Filters<Icon n="down" size={14} /></button>
        {roomy && sheet && <section className="filter-pop" aria-label="Filter the register">{filters}{done}</section>}</div></div>
    {!roomy && <Dialog open={sheet} onClose={() => setSheet(false)} title="Filter the register" className="sheet">{filters}{done}</Dialog>}
    {(active.length > 0 || get('q')) && <p className="applied">{active.length > 0 && <span>Only</span>}{active.map(k => <button key={k} type="button" onClick={() => put({ [k]: '' })}><span className="sr">Remove filter </span>{say(k)}<Icon n="close" size={14} /></button>)}<button type="button" className="btn-text" onClick={clear}>Clear all</button></p>}
    {list.status === 'error' ? <LoadProblem error={list.error} reload={list.reload} /> : !d ? <ul className="rows" role="status" aria-label="Loading records">{[0, 1, 2, 3, 4, 5, 6].map(i => <li key={i} className="row-load"><span className="k-skel load-id" /><span><i className="k-skel" style={{ width: 120 }} /><i className="k-skel" style={{ width: 220 - (i % 3) * 30 }} /></span></li>)}</ul>
      : !d.items.length ? <div className="empty" data-testid="empty"><h2>No record matches</h2><p>{get('q') ? `Nothing found for "${get('q')}"${active.length ? ' with these filters' : ''}. Check the spelling, or search by pickup locality.` : 'No record has all of these filters.'}</p><button type="button" className="btn-quiet" onClick={clear}>Clear search and filters</button></div>
      : <><div className="rows-head" aria-hidden><span>Animal and mark</span><span>Episode</span><span>Place</span><span>Condition</span><span>Last note</span></div><ul className="rows" ref={rows}>{d.items.map(c => <RegisterRow key={c.id} c={c} />)}</ul>
        <div className="pager"><button type="button" className="btn-quiet" disabled={d.page <= 1} onClick={() => put({ page: String(d.page - 1) })}>Previous</button><span>Page {d.page} of {Math.max(1, d.pages)}</span><button type="button" className="btn-quiet" data-testid="page-next" disabled={d.page >= d.pages} onClick={() => { put({ page: String(d.page + 1) }); scrollTo({ top: 0 }) }}>Next</button><button type="button" className="btn-text" onClick={() => downloadCsv(d.items)}>Download this page as CSV</button></div></>}
  </div>
}
function RegisterRow({ c }: { c: Case }) {
  const last = [...c.treatments].filter(t => t.date).sort((a, b) => b.date!.localeCompare(a.date!))[0]
  return <li data-k={c.id}><Link to={'/dogs/' + c.id} data-testid="case-link" data-case={c.id} className={cx('row', !isOpen(c) && 'is-closed')}>
    <Portrait record={c} /><span className="row-who"><strong className="animal-s">{c.name}</strong><span>{c.identificationMark ?? 'No mark recorded'}</span></span>
    <span className="row-ep"><b>{c.caseType === 'abc' ? 'ABC' : 'IPD/OPD'}{isOpen(c) && dayNumber(c) != null ? `, day ${dayNumber(c)}` : ''}</b><span>{isOpen(c) ? person(c) : statusLabel(c)}</span></span>
    <span className="row-place"><b>{c.kennelCluster ? `Kennel ${c.kennelCluster}` : 'No kennel'}</b><span>{c.pickupLocality ? `From ${c.pickupLocality}` : ''}</span></span>
    <span className="row-cond"><b>{c.generalCondition.filter(x => x !== 'ABC').join(', ') || (c.caseType === 'abc' ? 'Sterilisation' : 'Not recorded')}</b><span>{c.severity} severity</span></span>
    <span className="row-note">{last ? <><b>{dayWord(last.date!)}</b><span>{last.text}</span></> : <span>No notes yet</span>}</span>
  </Link></li>
}
