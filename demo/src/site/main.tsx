import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../../components/rounds/kit/kit.css'
import { cx, useMedia } from '../../../components/rounds/kit'
import type { Case } from '../../../components/rounds/model/types'
import { IdDrawing } from '../rounds/identity'
import './site.css'
import { ADMISSION, ATTENTION, bruno, closing, FILTERS, plural, six, sixDays, TOTAL, tuffy, waits, WAITING, whys, WRITTEN } from './data'
import { direct, flipNext, MOVES } from './motion'

const Tick = () => <svg className="tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5 10 17.5 19 7" /></svg>
const Arrow = () => <svg className="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 12h15M13 6l6 6-6 6" /></svg>
const GUIDED = './app/?tour=1', AS = (r: string) => `./app/?show=1&role=${r}`
const EMBEDDED = './app/?embed=1&tour=1'
/** A chapter of the page. */
function Scene({ name, tone, test, children, label }: { name: string; tone: string; test?: string; label: string; children: ReactNode }) {
  return <section className={'scene ' + name} data-scene={name} data-tone={tone} data-testid={test} aria-label={label}><div className="view">{children}</div></section>
}
function Cap({ n, title, children, className = '' }: { n: string; title: ReactNode; children?: ReactNode; className?: string }) {
  return <div className={'cap ' + className} data-cap={n}><h2>{title}</h2>{children && <div className="cap-more">{children}</div>}</div>
}

/* 1. The line, the row, the order */
function Walk({ sorted }: { sorted: boolean }) {
  return <Scene name="walk" tone="sky" test="sc-open" label="Today's round">
    <div className="world" data-world>
      <svg className="ground" aria-hidden><path data-ground /></svg>
      <ol className="dogs">{(sorted ? ATTENTION : ADMISSION).map(c => <li key={c.id} className={'dog ' + (waits(c) ? 'is-wait' : 'is-done')} data-dog={c.id}>
        <div className="dog-in"><IdDrawing c={c} view="body" /></div><span className="dot"><Tick /></span><strong>{c.name}</strong><span className="why">{waits(c) ? whys(c).map(w => <span key={w}>{w}</span>) : <span>Written today</span>}</span></li>)}</ol>
    </div>
    <div className="hero"><h1><span>One round.</span> <span>Every animal <i>written down.</i></span></h1><div className="hero-side"><p>ShelterCare is a daily record for animal shelters. Staff walk a route, write what they saw, and always know which animal is next.</p><p className="act"><a className="go" data-testid="launch-demo" href={GUIDED}>Play the guided demo<Arrow /></a><span className="cue">or scroll to walk the round<Arrow /></span></p></div><div className="hero-dog" aria-hidden><IdDrawing c={bruno} view="body" /></div></div>
    <div className="caps" data-testid="sc-challenge">
      <Cap n="row" className="cap-wide" title={<><span className="bl">Thirteen animals.</span> <span className="bl">{WAITING === 9 ? 'Nine' : WAITING} have no note yet.</span></>}><p>A day nobody wrote down looks the same as a day when nothing happened.</p></Cap>
      <Cap n="sort" className="cap-wide" title="So which one first?" />
      <Cap n="why" title="The gaps come forward. Each one says why."><p>The order sorts recorded facts. It is not a clinical score.</p></Cap>
    </div>
    <div className="iris" aria-hidden />
  </Scene>
}

/* 2. One stop, in the app's own interface */
const NOTE = 'Drip given. Ate half a bowl.'
function Card({ c, yesterday, text, next, k }: { c: Case; yesterday: [string, string]; text?: string; next: string; k: string }) {
  return <div className="p-card" data-card={k}><div className="p-id"><div><b>{c.name}</b><strong>{c.identificationMark}</strong><span>{c.gender === 'female' ? 'Female' : 'Male'}, {plural(c.age!, 'year')}</span></div><IdDrawing c={c} view="body" /></div>
    <div className="p-prev" data-prev={k}><p><strong>{yesterday[0]}</strong> Paravet Asha</p><p className="p-said">{yesterday[1]}</p></div>
    <div className="p-write"><p><strong>Today</strong><span className="p-state"><i />No entry today</span></p><div className="p-box"><span data-typed={k}>{text}</span><i className="caret" /></div></div><span className="p-next" hidden>{next}</span></div>
}
function Stop() {
  return <Scene name="stop" tone="coat" label="At Bruno's stop">
    <div className="caps">
      <Cap n="match" title="Match the markings."><p>The drawing shows coat and marks, so the record in hand belongs to the dog in front of you.</p></Cap>
      <Cap n="read" title="Read yesterday."><p>The last note sits directly above the empty box for today.</p></Cap>
      <Cap n="write" title="Write today."><p>One box, in plain words. It stays marked as waiting until the server confirms the save.</p></Cap>
      <Cap n="next" title="Save. Tuffy is already open."><p>The note folds onto the line and the next animal arrives under the same thumb.</p></Cap>
    </div>
    <p className="echo echo-old" data-echo="old" aria-hidden>{bruno.treatments.at(-1)!.text}</p><p className="echo" data-echo="new" aria-hidden />
    <div className="match" data-match><IdDrawing c={bruno} title="Identification drawing of Bruno's head" /><svg className="points" viewBox="0 0 600 600" aria-hidden><path d="M372 258 L440 58 H560" /><circle cx="372" cy="258" r="7" /><path d="M282 470 L190 572 H40" /><circle cx="282" cy="470" r="7" /></svg><span className="pt pt-a">Tan eyebrows</span><span className="pt pt-b">Grey muzzle</span></div>
    <div className="panel" data-panel role="img" aria-label="The app on a phone. Bruno's note is typed and saved, then Tuffy's stop opens."><div className="p-in" aria-hidden>
      <div className="p-top"><b>Today&apos;s round</b><span>Attention first</span></div>
      <div className="p-line"><div className="p-row"><span className="dot is-on"><Tick /></span><span><strong>{WRITTEN + 1} written today</strong>Laali, ABC-2044, 2037, Sheru</span></div>
        <div className="p-row p-new" data-new><span className="dot is-on"><Tick /></span><span><strong>Bruno</strong>{NOTE}</span></div>
        <Card k="bruno" c={bruno} yesterday={['Yesterday', bruno.treatments.at(-1)!.text]} text={NOTE} next="Tuffy" /><Card k="tuffy" c={tuffy} yesterday={['2 days ago', tuffy.treatments.at(-1)!.text]} next="Chikki" /></div>
      <div className="p-foot"><p><strong><span data-count>{WRITTEN + 1}</span> of {TOTAL}</strong>written</p><span className="p-save" data-save><span>Save, then Tuffy</span><span>Save, then Chikki</span></span><i className="press" /></div>
    </div></div>
  </Scene>
}

/* 3. Two people, one record */
function Clash() {
  return <Scene name="clash" tone="marigold" label="Two people change one record">
    <div className="clash-words"><h2><span data-w="a">Two people.</span> <span data-w="b">One record.</span> <span data-w="c">Nothing overwritten.</span></h2></div>
    <div className="slips"><article className="slip slip-you" data-slip="you"><h3>You, writing about Tuffy</h3><p className="said">Coughing less. Ate a little.</p><p className="stamp" data-stamp="you"><strong>Not saved yet.</strong> The record changed while you were writing. Your words are kept.</p></article>
      <span className="gate" aria-hidden data-gate />
      <article className="slip slip-them" data-slip="them"><h3>Dr Ira, in the same record</h3><p className="said"><del>Remarks not recorded</del> <ins>Moved beside the window.</ins></p><p className="stamp" data-stamp="them"><Tick /><strong>Saved 10:42</strong></p></article></div>
    <p className="clash-end" data-w="d">The screen shows both versions and waits for a person to decide. Nothing is retried behind their back.</p>
  </Scene>
}

/* 4. Six days, then a doctor */
const DAYS = [...sixDays, '']
function Six() {
  return <Scene name="six" tone="white" label="Day six">
    <div className="num" aria-hidden><div data-nums>{DAYS.map((_, i) => <span key={i}>{i}</span>)}</div></div>
    <ol className="days">{sixDays.map((t, i) => <li key={i} data-day={i}><strong>{i ? `Day ${i}` : 'Admitted'}</strong><span>{t}</span></li>)}</ol>
    <div className="caps"><Cap n="six" title="Day six asks for a doctor."><p>It is a prompt, not a decision. The doctor looks, chooses the severity, and may move the animal to in-patient care.</p></Cap>
      <Cap n="one" title="Two episodes. One history."><p>The sterilisation record closes and the in-patient record opens in a single step. If either half fails, neither happens.</p></Cap></div>
    <div className="track" aria-hidden><svg data-track><path data-t="abc" /><path data-t="ipd" /></svg>{DAYS.map((_, i) => <span className="dot" key={i} data-tdot={i}><Tick /></span>)}<span className="dot tr-ipd" data-tdot="ipd" /><span className="tr-l" data-tl="abc">ABC</span><span className="tr-l" data-tl="ipd">IPD</span><div className="walker" data-walker><span><IdDrawing c={six} view="body" /></span></div></div>
  </Scene>
}

/* 5. The register, as something to press */
function Register() {
  const [f, setF] = useState(0), list = useRef<HTMLUListElement>(null), before = useRef<(() => void) | null>(null), hit = ATTENTION.filter(FILTERS[f].test), rest = ATTENTION.filter(c => !hit.includes(c))
  useLayoutEffect(() => { before.current?.(); before.current = null }, [f])
  return <section className="ask" data-scene="ask" data-tone="white" aria-label="The register">
    <div className="ask-head"><h2>Someone asks about an animal.</h2><p>The register answers in drawings, names and written marks. Try a question.</p></div>
    <div className="chips" role="group" aria-label="Filter the register">{FILTERS.map((x, i) => <button type="button" key={x.label} aria-pressed={i === f} onClick={() => { if (i === f) return; before.current = flipNext(list.current!); setF(i) }}>{x.label}<b>{ATTENTION.filter(x.test).length}</b></button>)}</div>
    <p className="sr" role="status">{plural(hit.length, 'animal')} shown for {FILTERS[f].label}</p>
    <ul className={'field n-' + (hit.length > 9 ? 'all' : hit.length > 4 ? 'many' : 'few')} ref={list}>{[...hit, ...rest].map(c => <li key={c.id} data-flip-id={c.id} className={hit.includes(c) ? 'is-hit' : 'is-rest'} aria-hidden={!hit.includes(c) || undefined}><IdDrawing c={c} /><strong>{c.name}</strong><span>{c.identificationMark}</span></li>)}</ul>
  </section>
}

/* 6. Thirteen of thirteen */
function Closing() {
  return <section className="closing" data-scene="closing" data-tone="ink" aria-label="The round closes">
    <ol className="names">{closing.map(({ c, note }) => <li key={c.id} data-name><span className="dot"><Tick /></span><strong>{c.name}</strong><span>{note}</span></li>)}<li className="ln" aria-hidden><i data-fill /></li></ol>
    <div className="closed-end"><h2 data-rise>Round closed.</h2><p data-rise>Thirteen notes, and a short list of what a doctor still has to look at. Nobody has to ask who was missed.</p></div>
  </section>
}

/* 7. Engineering, one small drawing for each rule */
const DOT = (x: number, y: number, k = '') => <circle cx={x} cy={y} r="9" className={'d-dot ' + k} />
const FACTS: [string, string, ReactNode][] = [
  ['Two people cannot silently overwrite each other', 'Every change to a case names the version that was opened. If the record has moved on, nothing is saved and both versions are shown.', <><path d="M10 30 H112 M10 90 H84" /><path d="M112 12 V108" className="d-strong" />{DOT(150, 30)}{DOT(84, 90, 'is-wait')}<path d="M112 30 H141" /></>],
  ['A lost connection cannot create a second animal', 'A repeated admission or transfer is recognised and answered with the first result.', <><path d="M10 24 H70 L110 60" /><path d="M10 60 H110" /><path d="M10 96 H70 L110 60" /><path d="M110 60 H171" className="d-strong" />{DOT(180, 60)}</>],
  ['A move to IPD happens completely or not at all', 'Closing one episode and opening the next is a single transaction.', <><path d="M10 60 H70 C100 60 100 28 130 28 H171" /><path d="M70 60 C100 60 100 92 130 92 H171" /><path d="M180 28 V92" className="d-strong" />{DOT(180, 28)}{DOT(180, 92)}</>],
  ['Corrections keep the original', 'The earlier wording, the author and the reason stay in the history.', <><path d="M10 40 H130" /><path d="M4 47 L136 33" className="d-strike" /><path d="M10 84 H171" className="d-strong" />{DOT(180, 84)}</>],
  ['Each role sees what it may do', 'Permissions are checked on the server for every request, whatever the screen shows.', <><path d="M10 28 H171" /><path d="M10 60 H121" /><path d="M10 92 H71" />{DOT(180, 28)}{DOT(130, 60)}{DOT(80, 92)}</>],
  ['Documents are not public files', 'They open through short-lived links, after the reader is authorised.', <><path d="M10 60 H81" className="d-strong" />{DOT(90, 60)}<path d="M99 60 H190" className="d-fade" /></>],
]
function Engineering() {
  return <section className="eng" id="engineering" data-scene="eng" data-tone="white" data-testid="sc-engineering" aria-label="Engineering"><h2 data-rise>What keeps the record honest</h2>
    <dl>{FACTS.map(([a, b, d]) => <div key={a} data-fact><dt><svg viewBox="0 0 200 120" aria-hidden>{d}</svg>{a}</dt><dd>{b}</dd></div>)}</dl>
    <p className="eng-end">More than 300 automated tests cover these rules, including runs against a real database replica set. The public demo is a separate build with invented data and no connection to a live system.</p></section>
}

/* 8. The real thing */
/** The demo itself, in a frame scaled to the width it is given. */
function Live() {
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0)
  useLayoutEffect(() => { const f = () => setScale(box.current!.clientWidth / 1180); f(); const o = new ResizeObserver(f); o.observe(box.current!); return () => o.disconnect() }, [])
  return <div ref={box} className="live"><iframe src={EMBEDDED} title="ShelterCare guided demo, running with invented records" style={{ width: 1180, height: 820, transform: `scale(${scale})` }} /></div>
}
function Demo() {
  const phone = useMedia('(max-width: 759px)'), [live, setLive] = useState(false), frame = useRef<HTMLDivElement>(null), on = live && !phone
  return <section className="demo" data-scene="demo" data-tone="sky" data-testid="sc-demo" aria-label="Demo">
    <div className="demo-text"><h2 data-rise>Now walk it yourself.</h2><div data-rise><p>Eight stops, each played on the app&apos;s own screens with invented animals. Touch anything and it stops, so you can take over.</p><p className="act"><a className="go" href={GUIDED}>Play the guided demo<Arrow /></a></p></div></div>
    <p className="as" data-rise><span>Or explore it as</span><a href={AS('paravet')}>a paravet<Arrow /></a><a href={AS('doctor')}>a doctor<Arrow /></a><a href={AS('admin')}>an administrator<Arrow /></a></p>
    <div className={cx('devices', on && 'is-live')}><div className="tablet" data-tablet ref={frame}>{on ? <Live /> : <><img src="/shots/round-tablet.jpg" width="1180" height="820" loading="lazy" alt="Today's round on a tablet. The route of thirteen animals is on the left and one stop is open." /><button type="button" className="go play" onClick={() => { setLive(true); setTimeout(() => { const b = frame.current!.parentElement!; scrollBy({ top: b.getBoundingClientRect().top - 72, behavior: MOVES.matches ? 'smooth' : 'auto' }); frame.current!.querySelector('iframe')?.focus({ preventScroll: true }) }, 60) }}>Play it here<Arrow /></button></>}</div>
      <div className="hand"><img src="/shots/round-phone.jpg" width="390" height="780" loading="lazy" alt={phone ? "Today's round on a phone, with one stop open." : ''} /></div></div>
    <p className="note">All cases, people and places are synthetic. The dogs are illustrations: identification drawings of coat and markings, used to match an animal to its record. The working app shows each animal&apos;s own photograph.</p>
  </section>
}

function Showcase() {
  const root = useRef<HTMLDivElement>(null)
  const [sorted, setSorted] = useState(false), [written, setWritten] = useState(WRITTEN), before = useRef<(() => void) | null>(null)
  useLayoutEffect(() => direct(root.current!, {
    onSort: () => { before.current = flipNext(root.current!.querySelector<HTMLElement>('.dogs')!); setSorted(true) },
    onWritten: n => setWritten(Math.max(WRITTEN, n)),
  }), [])
  useLayoutEffect(() => { before.current?.(); before.current = null }, [sorted])
  return <div ref={root}><header className="bar"><a href="#top" className="who" aria-label="ShelterCare, back to the top"><img src="/sheltercare-mark.png" alt="" width="30" height="30" /><span>ShelterCare</span></a><p className="tally" aria-hidden style={{ '--n': written / TOTAL } as CSSProperties}><span><b data-tally>{written}</b> of {TOTAL} written</span><i /></p><a className="bar-go" href={GUIDED}>Guided demo</a></header>
    <main id="top"><Walk sorted={sorted} /><div data-testid="sc-walkthrough"><Stop /><Clash /><Six /><Register /><Closing /></div><Engineering /><Demo /></main>
    <footer className="rev" data-tone="ink" data-scene="rev" data-testid="sc-revorks"><div className="sit" data-sit aria-hidden><IdDrawing c={bruno} view="body" /></div><p className="rev-name" aria-hidden data-rev>Revorks</p><div className="rev-row"><p>ShelterCare was designed and built by Revorks, a studio for operational software.</p><a href="https://revorks-digital.com">revorks-digital.com</a></div></footer></div>
}
createRoot(document.getElementById('root')!).render(<Showcase />)
