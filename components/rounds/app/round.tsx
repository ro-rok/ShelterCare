import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { bloodTestDue, dayOf, today, todayEntry, fmtDayLong, fmtTime, type Case, type Staff } from '../model'
import { bring, cx, Dialog, go, Link, LoadProblem, Portrait, useCase, useApp, useMedia, useRead, useRoute } from '../kit'
import { entryMark, latest, useEntry, useEntryMarks, useHasDraft, waits } from './drafts'
import { Care, Composer, DocPanel, Dot, Icon, Ident, Notes, Pairs, StopTools, ToolSheet, Why, type Tool } from './parts'
import { firstWalk, isFresh, Roll, stamp, useGlide, useRearrange } from './move'
import { dayStamp, dayWord, forgetRoute, newsSince, nextWaiting, ORDERS, plural, reasonLine, reasons, sequence, wroteAt, type News, type Order } from './route'

let lastStop = '', lastOrder: Order = 'attention'
/** Used when the demo starts again. */
export const restartRound = () => { lastStop = ''; lastOrder = 'attention'; forgetRoute() }
export function Round() {
  const { actor } = useApp(), list = useRead(a => a.worklist(), [], { live: true }), route = useRoute()
  const asked = route.query.get('stop'), [order, setOrderRaw] = useState<Order>((route.query.get('by') as Order) || lastOrder)
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { document.title = "Today's round · ShelterCare" }, [])
  useEntryMarks(list.data)
  const setOrder = (o: Order) => { lastOrder = o; forgetRoute(); setOrderRaw(o) }
  if (list.status === 'error') return <div className="page" data-testid="screen-today"><h1 className="title" ref={h}>Today&apos;s round</h1><LoadProblem error={list.error} reload={list.reload} /></div>
  if (list.status === 'loading') return <RoundLoading />
  const stops = sequence(list.data.map(latest), order, actor!.id), waiting = stops.filter(waits)
  const here = asked === 'end' ? undefined : stops.find(c => c.id === asked) ?? stops.find(c => c.id === lastStop) ?? waiting[0]
  if (!stops.length) return <div className="page" data-testid="screen-today"><h1 className="title" ref={h}>Today&apos;s round</h1><div className="empty" data-testid="empty"><h2>No animal is on the round</h2><p>Open cases appear here as soon as they are admitted.</p><Link to="/admit" className="btn">Admit an animal</Link></div></div>
  return <RoundView stops={stops} here={here} order={order} setOrder={setOrder} reload={list.reload} me={actor!} />
}
const select = (id: string) => { lastStop = id === 'end' ? '' : id; go('/?stop=' + id, true) }

function RoundView({ stops, here, order, setOrder, reload, me }: { stops: Case[]; here?: Case; order: Order; setOrder: (o: Order) => void; reload: () => void; me: Staff }) {
  const wide = useMedia('(min-width: 1000px)'), third = useMedia('(min-width: 1340px)'), phone = useMedia('(max-width: 699px)'), tablet = !wide && !phone, [open, setOpen] = useState<'route' | 'news' | null>(null), [said, setSaid] = useState('')
  const moved = useRef(false), top = useRef<HTMLHeadingElement>(null), written = stops.filter(c => !waits(c)).length, total = stops.length
  const pick = (id: string) => { moved.current = true; setOpen(null); select(id) }
  // After a move, the open stop comes to the top of the screen and takes focus.
  useLayoutEffect(() => { if (!moved.current) return; moved.current = false; const el = top.current; el?.focus({ preventScroll: true }); if (!wide) bring(el?.closest('.stop, .closed') ?? el, 'start', 'smooth'); else bring(document.querySelector('.route .is-here')) }, [here?.id, wide])
  const saved = (c: Case) => { stamp(c.id); const n = nextWaiting(stops.map(x => (x.id === c.id ? c : x)), c.id); setSaid(`Saved for ${c.name} at ${wroteAt(c)}. ${n ? `Next stop: ${n.name}.` : 'Every animal on the round has an entry.'}`); pick(n?.id ?? 'end') }
  const stop = here ? <Stop key={here.id} record={here} stops={stops} reload={reload} onSaved={saved} onSkip={pick} headRef={top} phone={phone} written={written} /> : <Closed stops={stops} headRef={top} onPick={pick} />
  const news = newsSince(stops, me)
  const head = <div className="round-head"><h1 className="title">Today&apos;s round</h1><p className="round-day">{fmtDayLong(today())}</p><p className="round-count"><strong><Roll v={written} /> of {total}</strong> written{total > written ? <>, <Roll v={total - written} /> waiting</> : ''}</p><Prog n={written / total} />{!third && <button type="button" className="btn-text" onClick={() => setOpen('news')}>{plural(news.items.length, 'update')} since your last round</button>}</div>
  const orderPick = <OrderPick order={order} setOrder={setOrder} />
  return <div className={cx('round', wide ? 'round-wide' : phone ? 'round-phone' : 'round-tablet', third && 'has-news')} data-testid="screen-today">
    <p className="sr" role="status">{said}</p>
    {wide ? <><section className="route-col" aria-label="Route">{head}{orderPick}<Route stops={stops} here={here} order={order} onPick={pick} /></section><div className="stop-col">{stop}</div>{third && <aside className="news-col"><h2>Since your last round</h2><NewsList news={news} onPick={pick} /></aside>}</>
      : phone ? <><div className="round-head"><h1 className="title">Today&apos;s round</h1><p className="round-day">{dayStamp(today())}</p></div><div className="phone-row">{orderPick}<button type="button" className="btn-quiet" onClick={() => setOpen('news')}>{plural(news.items.length, 'update')}<span className="sr"> since your last round</span></button></div><Route stops={stops} here={here} order={order} onPick={pick} inline={stop} /></>
      : <>{head}<Strip stops={stops} here={here} onPick={pick} onAll={() => setOpen('route')} />{stop}</>}
    {tablet && <Dialog open={open === 'route'} onClose={() => setOpen(null)} title={`All ${total} stops`} className="sheet"><>{orderPick}<Route stops={stops} here={here} order={order} onPick={pick} /></></Dialog>}
    {!third && <Dialog open={open === 'news'} onClose={() => setOpen(null)} title="Since your last round" className="sheet"><NewsList news={news} onPick={pick} /></Dialog>}
  </div>
}
const Prog = ({ n }: { n: number }) => <i className="prog" aria-hidden style={{ '--n': n } as React.CSSProperties} />
function OrderPick({ order, setOrder }: { order: Order; setOrder: (o: Order) => void }) {
  const o = ORDERS.find(x => x.value === order)!
  return <div className="order"><label><span className="order-l">Order</span><select value={order} onChange={e => setOrder(e.target.value as Order)}>{ORDERS.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label><p>{o.rule}</p></div>
}

/* ── The line. Solid behind, dashed ahead. ── */
function Route({ stops, here, order, onPick, inline }: { stops: Case[]; here?: Case; order: Order; onPick: (id: string) => void; inline?: React.ReactNode }) {
  const draft = useHasDraft(), [unfold, setUnfold] = useState(false), list = useRef<HTMLOListElement>(null), [first, setFirst] = useState(firstWalk)
  useRearrange(list, order + stops.length); useGlide(list)
  useEffect(() => { if (!first) return; const t = setTimeout(() => setFirst(false), 900); return () => clearTimeout(t) }, [first])
  // Finished stops at the start fold into one line, so the open stop stays near the top.
  const lead = order === 'kennel' ? 0 : stops.findIndex(c => waits(c) || c.id === here?.id), n = lead < 0 ? stops.length : lead, fold = !!inline && n > 1 && !unfold ? n - (here && n === stops.findIndex(c => c.id === here.id) && lastWasMine(stops[n - 1]) ? 1 : 0) : 0
  const shown = stops.slice(fold), rows: React.ReactNode[] = []
  if (fold > 0) rows.push(<li key="fold" className="st is-done is-fold"><button type="button" onClick={() => setUnfold(true)} aria-expanded={false}><Dot mark="done" /><span className="st-text"><strong>{fold} written today</strong><span>{stops.slice(0, fold).map(c => c.name).join(', ')}</span></span><Icon n="down" /></button></li>)
  shown.forEach((c, i) => {
    if (order === 'kennel' && (i === 0 || shown[i - 1].kennelCluster !== c.kennelCluster)) rows.push(<li key={'k' + c.id} className="st-kennel"><h2>{c.kennelCluster ? `Kennel ${c.kennelCluster}` : 'No kennel recorded'}</h2></li>)
    const at = c.id === here?.id, wait = waits(c)
    rows.push(inline && at ? <li key={c.id} className="st is-here is-open" aria-current="step">{inline}</li> : <Row key={c.id} i={i} c={c} at={at} wait={wait} draft={draft(c.id)} onPick={onPick} order={order} />)
  })
  return <ol ref={list} className={cx('route', inline && 'route-inline', first && 'is-first')}>{rows}{inline && !here ? <li className="st is-here is-open">{inline}</li> : <li className={cx('st st-end', !here && 'is-here')}><button type="button" onClick={() => onPick('end')}><Dot mark="end" here={!here} /><span className="st-text"><span>{stops.some(waits) ? 'End of the round' : 'Round closed'}</span></span></button></li>}{!inline && <li className="glide" aria-hidden />}</ol>
}
const lastWasMine = (c?: Case) => { const t = c && todayEntry(c); return !!t?.enteredAt && Date.now() - Date.parse(t.enteredAt) < 900_000 }
function Row({ i, c, at, wait, draft, onPick, order }: { i: number; c: Case; at: boolean; wait: boolean; draft: boolean; onPick: (id: string) => void; order: Order }) {
  const rs = reasons(c).filter(r => r.kind !== 'entry')
  return <li data-k={c.id} style={{ '--i': i } as React.CSSProperties} className={cx('st', at && 'is-here', wait ? 'is-wait' : 'is-done', !wait && isFresh(c.id) && 'is-fresh')} aria-current={at ? 'step' : undefined}><button type="button" onClick={() => onPick(c.id)}>
    <Dot mark={entryMark(c)} here={at} />
    {(wait || at) && <Portrait record={c} />}
    <span className="st-text"><span className="st-top"><strong className="animal-s">{c.name}</strong>{order !== 'kennel' && c.kennelCluster && <span className="st-place">{c.kennelCluster}</span>}</span>
      {wait && <span className="st-mark">{c.identificationMark ?? 'No mark recorded'}</span>}
      {wait ? <span className="st-why">{entryMark(c) === 'unsure' ? 'Entry not confirmed' : <>{rs.length ? reasonLine(rs) : "Today's entry"}{draft && <>. <em>Unsaved text</em></>}</>}</span> : <span className="st-note">{draft && <em>Unsaved edits. </em>}{todayEntry(c)!.text}</span>}
      {!wait && <span className="sr">Written at {wroteAt(c)}</span>}</span>
  </button></li>
}
/** Tablet held upright: the route turned on its side, one behind and the next few ahead. */
function Strip({ stops, here, onPick, onAll }: { stops: Case[]; here?: Case; onPick: (id: string) => void; onAll: () => void }) {
  const i = here ? stops.findIndex(c => c.id === here.id) : stops.length, from = Math.max(0, Math.min(i - 1, stops.length - 5)), part = stops.slice(from, from + 5)
  return <nav className="strip" aria-label="Next stops"><ol>{part.map(c => { const wait = waits(c), at = c.id === here?.id, rs = reasons(c).filter(r => r.kind !== 'entry')
    return <li key={c.id} className={cx('sp', at && 'is-here', wait ? 'is-wait' : 'is-done')} aria-current={at ? 'step' : undefined}><button type="button" onClick={() => onPick(c.id)}><Dot mark={entryMark(c)} here={at} /><span className="sp-in"><Portrait record={c} /><strong className="animal-s">{c.name}</strong></span><span className="sp-why">{entryMark(c) === 'unsure' ? 'Not confirmed' : wait ? rs[0]?.short ?? "Today's entry" : `Written ${wroteAt(c)}`}</span></button></li> })}</ol><button type="button" className="btn-quiet strip-all" onClick={onAll}>All {stops.length}<br />stops</button></nav>
}

/* ── The open stop ── */
function Stop({ record, stops, reload, onSaved, onSkip, headRef, phone, written }: { record: Case; stops: Case[]; reload: () => void; onSaved: (c: Case) => void; onSkip: (id: string) => void; headRef: React.Ref<HTMLHeadingElement>; phone: boolean; written: number }) {
  const view = useCase(record.id), [tool, setTool] = useState<Tool | null>(null), raw = useEntry(record, reload), r = raw.record, beside = useMedia('(min-width: 1180px)'), doc = beside && tool?.t === 'doc' ? tool.media : null, next = nextWaiting(stops, r.id), busy = raw.write.state === 'saving'
  const both = () => { reload(); view.reload() }
  const e = { ...raw, save: async () => { const x = await raw.save(); if (x) onSaved(x); return x } }
    const buttons = <><button type="button" className="btn-quiet skip" onClick={() => onSkip(next?.id ?? 'end')}>{waits(r) ? 'Skip' : 'Next'}</button><button type="button" className={cx('btn save', busy && 'is-saving')} data-testid="entry-save" disabled={!e.ready || busy || e.write.wait > 0} onClick={() => void e.save()}>{busy ? 'Saving' : next ? `Save, then ${next.name}` : 'Save and close round'}</button></>
  const who = <Ident record={r} id={'n-' + r.id} headRef={headRef} />, now = <div className="stop-main"><Why record={r} onTool={setTool} line={phone} /><Notes record={r} onTool={setTool} phone={phone} /></div>
  const tools = <StopTools record={r} onTool={setTool} />, more = <div className="stop-side"><Care record={r} reload={both} /><Pairs record={r} fields={['generalCondition', 'prescription', 'remarks', 'bloodTest', 'vaccination']} /></div>
  const write = <Composer record={r} e={e} foot={!phone && <div className="write-foot"><p>{next ? '' : 'This is the last animal waiting.'}</p>{buttons}</div>} />
  return <article className="stop" aria-labelledby={'n-' + r.id}>
    {phone ? <>{who}{now}{write}{tools}{more}</> : <><div className="stop-scroll">{who}{tools}{doc ? <DocPanel media={doc} record={r} onTool={setTool} /> : <div className="stop-body">{now}{more}</div>}</div>{write}</>}
    {phone && <div className="thumb" role="group" aria-label="Save today's note"><Prog n={written / stops.length} /><p><strong><Roll v={written} /> of {stops.length}</strong><span>written</span></p>{buttons}</div>}
    {view.status === 'error' && <LoadProblem error={view.error} reload={view.reload} />}
    <ToolSheet tool={doc ? null : tool} setTool={setTool} record={view.data ? r : undefined} reload={both} onGo={go} />
  </article>
}

/* ── End of the route ── */
function Closed({ stops, headRef, onPick }: { stops: Case[]; headRef: React.Ref<HTMLHeadingElement>; onPick: (id: string) => void }) {
  const left = stops.filter(waits), blood = stops.filter(bloodTestDue), six = stops.filter(c => reasons(c).some(r => r.kind === 'day-six'))
  const last = stops.map(c => todayEntry(c)?.enteredAt ?? '').sort().at(-1)
  return <article className="closed" aria-labelledby="closed-h"><h2 id="closed-h" className="animal" ref={headRef} tabIndex={-1}>{left.length ? `${plural(left.length, 'animal')} still waiting` : 'Round closed'}</h2>
    <p>{left.length ? 'You reached the end of the route. These stops have no entry today.' : `All ${stops.length} open animals have an entry today. The last was saved at ${last ? fmtTime(last) : ''}.`}</p>
    {left.length > 0 && <ul className="closed-list">{left.map(c => <li key={c.id}><button type="button" onClick={() => onPick(c.id)}><Portrait record={c} /><span><strong className="animal-s">{c.name}</strong><span>{reasonLine(reasons(c))}</span></span></button></li>)}</ul>}
    {(blood.length > 0 || six.length > 0) && <><h3>Still open for a doctor</h3><ul className="closed-list">{[...six.map(c => [c, 'Day 6 since ABC admission'] as const), ...blood.map(c => [c, 'Blood test due'] as const)].map(([c, w]) => <li key={c.id + w}><Link to={'/dogs/' + c.id} data-testid="case-link" data-case={c.id}><Portrait record={c} /><span><strong className="animal-s">{c.name}</strong><span>{w}</span></span></Link></li>)}</ul></>}
  </article>
}

/* ── What others did ── */
function NewsList({ news, onPick }: { news: { since: string; items: News[] }; onPick: (id: string) => void }) {
  const [all, setAll] = useState(false), shown = all ? news.items : news.items.slice(0, 7)
  return <div className="news"><p className="soft">What others wrote, corrected or admitted since {dayStamp(news.since)}, the last day you wrote before today.</p>
    {!news.items.length && <p>Nothing from anyone else.</p>}
    <ul>{shown.map((n, i) => { const day = dayWord(dayOf(n.at)), prev = i && dayWord(dayOf(shown[i - 1].at)); return <li key={n.id}>{day !== prev && <h3>{day}</h3>}<button type="button" onClick={() => onPick(n.c.id)}><span className="news-top"><strong className="animal-s">{n.c.name}</strong><time>{fmtTime(n.at)}</time></span><span>{n.who} {n.what}{n.text ? ':' : ''}</span>{n.text && <span className="news-text">{n.text}</span>}</button></li> })}</ul>
    {news.items.length > shown.length && <button type="button" className="btn-text" onClick={() => setAll(true)}>Show {news.items.length - shown.length} more</button>}</div>
}

function RoundLoading() {
  return <div className="round round-loading" data-testid="screen-today" role="status" aria-label="Loading the round"><div className="route-col"><h1 className="title">Today&apos;s round</h1><p className="soft">Loading the route</p>{[0, 1, 2, 3, 4, 5].map(i => <div className="load-row" key={i}><span className="k-skel load-dot" /><span className="k-skel load-id" /><span><i className="k-skel" style={{ width: 90 + (i % 3) * 24 }} /><i className="k-skel" style={{ width: 150 - (i % 2) * 30 }} /></span></div>)}</div><div className="stop-col"><div className="stop load-stop"><span className="k-skel" style={{ height: 120 }} /><span className="k-skel" style={{ height: 90 }} /><span className="k-skel" style={{ height: 140 }} /></div></div></div>
}
