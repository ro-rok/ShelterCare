import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { forgetAll } from '../../../components/rounds/app/drafts'
import { Icon } from '../../../components/rounds/app/parts'
import { restartRound } from '../../../components/rounds/app/round'
import { bring, cx, discardUnsaved, go, useApp } from '../../../components/rounds/kit'
import { ROLE_LABEL } from '../../../components/rounds/model/rules'
import type { Role } from '../../../components/rounds/model/types'
import { useStore, userFor } from './context'
import type { WriteFault } from './engine/types'
import './tour.css'

const params = new URLSearchParams(location.search)

/* The demo. Every stop starts from the same invented records, so it plays the same way each time and can be opened in any order.
   It uses the real screens: it types into the real box and presses the real buttons. */
export const SHOW = params.get('tour') === '1' || params.get('show') === '1'
const STILL = matchMedia('(prefers-reduced-motion: reduce)'), ROLES: Role[] = ['paravet', 'doctor', 'admin']
const roleName = (r: Role) => (r === 'admin' ? 'Administrator' : ROLE_LABEL[r])

class Stopped extends Error {}
/** What a stop can do on screen. Every step checks that nobody has taken over. */
function hand(live: () => boolean, dot: HTMLElement) {
  const wait = async (ms: number) => { await new Promise(r => setTimeout(r, STILL.matches ? Math.min(ms, 120) : ms)); if (!live()) throw new Stopped() }
  const find = async (q: string) => { for (let i = 0; i < 70; i++) { const el = [...document.querySelectorAll<HTMLElement>(q)].find(e => e.offsetParent && !(e as HTMLButtonElement).disabled); if (el) return el; await new Promise(r => setTimeout(r, 60)); if (!live()) throw new Stopped() } throw new Stopped() }
  const until = async (done: () => boolean) => { for (let i = 0; i < 80 && !done(); i++) { await new Promise(r => setTimeout(r, 60)); if (!live()) throw new Stopped() } }
  const see = (el: HTMLElement) => { const r = el.getBoundingClientRect(), top = document.querySelector('.guide')!.getBoundingClientRect().bottom + 70; if (r.top < top || r.bottom > innerHeight - 90) bring(el, 'center', STILL.matches ? 'auto' : 'smooth') }
  const reach = async (el: HTMLElement) => {
    see(el); await wait(340); if (STILL.matches) return
    const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 170), y = r.top + Math.min(r.height / 2, 40)
    dot.style.opacity = '1'; dot.style.transform = `translate(${x}px, ${y}px)`; await wait(460)
  }
  const point = async (q: string | HTMLElement, ms = 900) => { const el = typeof q === 'string' ? await find(q) : q; see(el); await wait(260); el.animate([{ boxShadow: '0 0 0 0 rgb(143 208 255 / 0)' }, { boxShadow: '0 0 0 5px rgb(143 208 255 / 1)', offset: .25 }, { boxShadow: '0 0 0 5px rgb(143 208 255 / 1)', offset: .7 }, { boxShadow: '0 0 0 12px rgb(143 208 255 / 0)' }], { duration: STILL.matches ? 1600 : ms, easing: 'ease-out' }) }
  return {
    wait, find, until, point, leave: () => { dot.style.opacity = '0' },
    press: async (q: string) => { const el = await find(q); await reach(el); if (!STILL.matches) { dot.animate([{ scale: 1 }, { scale: .6 }, { scale: 1 }], { duration: 260 }); await wait(130) } el.click(); await wait(120) },
    type: async (text: string) => {
      const el = await find('[data-testid=entry-input]') as HTMLTextAreaElement, set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      await reach(el); dot.style.opacity = '0'; for (let i = STILL.matches ? text.length : 1; i <= text.length; i++) { set.call(el, text.slice(0, i)); el.dispatchEvent(new Event('input', { bubbles: true })); if (i % 2 === 0) await wait(text[i - 1] === '.' ? 130 : 26) }
      await wait(320)
    },
  }
}
type Hand = ReturnType<typeof hand>
interface Stop { title: string; text: string; as: Role; at: string; fault?: WriteFault; play: (h: Hand) => Promise<void> }
const SAVE = '[data-testid=entry-save]', TOP = '/?by=attention&stop='
const STOPS: Stop[] = [
  { title: 'Who needs a note first?', text: 'Nine of thirteen animals have none today. They come first, and each one says why.', as: 'paravet', at: TOP + 'abc-2041',
    play: async h => { await h.wait(700); await h.find('.is-wait'); for (const el of [...document.querySelectorAll<HTMLElement>('.route .is-wait > button, .strip .is-wait > button')].filter(e => e.offsetParent).slice(0, 4)) { void h.point(el, 1500).catch(() => {}); await h.wait(300) } } },
  { title: 'Write it and walk on', text: 'One box and one button. The tick waits for a confirmed save, then the next animal opens.', as: 'paravet', at: TOP + 'bruno',
    play: async h => { await h.wait(500); await h.type('Ate half a bowl. Drip given.'); await h.press(SAVE); h.leave(); await h.until(() => !/Bruno/.test(document.querySelector('.stop .ident')?.textContent ?? 'Bruno')); await h.wait(420); await h.point('.stop .ident') } },
  { title: 'A colleague got there first', text: 'Someone changed this record during the note. Nothing is overwritten, and the words stay in the box.', as: 'paravet', at: TOP + 'tuffy', fault: 'stale',
    play: async h => { await h.wait(500); await h.type('Coughing less. Ate a little.'); await h.press(SAVE); h.leave(); await h.point('.k-problem', 1500) } },
  { title: 'The connection drops', text: 'No answer came back, so the app does not say it was saved. It asks for the record to be checked first.', as: 'paravet', at: TOP + 'chikki', fault: 'no-response',
    play: async h => { await h.wait(500); await h.type('Came off the mat to eat.'); await h.press(SAVE); h.leave(); await h.point('.k-problem', 1500) } },
  { title: 'Day six asks for a doctor', text: 'The app gives a prompt. The doctor decides, and no severity is chosen in advance.', as: 'doctor', at: TOP + 'abc-2041',
    play: async h => { await h.wait(700); await h.press('.why button'); h.leave(); await h.wait(500); await h.point('dialog[open] .k-options', 1500) } },
  { title: 'Two stays, one history', text: 'This dog moved to in-patient care. The notes from the first stay are still there, in order.', as: 'doctor', at: '/dogs/ipd-2037',
    play: async h => { await h.point('.episodes', 1500); await h.wait(1500); await h.point('.day-route .st-junction .day', 1700) } },
  { title: 'Each role sees its own work', text: 'A paravet has opened an administrator’s page. The server refuses, and nothing on it was loaded.', as: 'paravet', at: '/notifications',
    play: async h => { await h.wait(400); await h.point('[data-testid=screen-forbidden] h1', 1500) } },
  { title: 'Your turn', text: 'Everything here works. Choose who to be, and start again whenever you like.', as: 'paravet', at: TOP + 'abc-2041', play: async () => {} },
]

export function DemoBar({ onRestart }: { onRestart: () => void }) {
  const store = useStore(), { role, signedIn } = useApp(), [at, setAt] = useState(params.get('tour') === '1' ? 0 : -1), [busy, setBusy] = useState(false), [again, setAgain] = useState(false)
  const bar = useRef<HTMLElement>(null), dot = useRef<HTMLElement>(null), next = useRef<HTMLButtonElement>(null), token = useRef(0), first = useRef(true), touring = at >= 0, last = at === STOPS.length - 1, s = STOPS[at]
  const signInAs = useCallback((as: Role) => { const who = userFor(store, as); if (who) signedIn(who) }, [store, signedIn])
  // The app sits under the bar, whatever height its words need.
  useLayoutEffect(() => { const f = () => document.documentElement.style.setProperty('--top', bar.current!.offsetHeight + 'px'); f(); const o = new ResizeObserver(f); o.observe(bar.current!); return () => o.disconnect() }, [])
  const fresh = useCallback((as: Role, to: string) => { token.current++; discardUnsaved(); forgetAll(); restartRound(); store.reset(); signInAs(as); go(to, true); onRestart() }, [store, signInAs, onRestart])
  const open = useCallback(async (i: number, focus = true) => {
    const stop = STOPS[i]; fresh(stop.as, stop.at); const mine = token.current; setAt(i); setBusy(true); store.arrange(stop.fault ?? 'none')
    const h = hand(() => token.current === mine, dot.current!); h.leave()
    // Screens take focus when they open. A presenter who is pressing Next needs it back.
    const back = () => { if (focus && token.current === mine) next.current?.focus({ preventScroll: true }) }
    try { await h.wait(60); back(); await stop.play(h) } catch (e) { if (!(e instanceof Stopped)) throw e } finally { if (token.current === mine) { h.leave(); setBusy(false); back() } }
  }, [fresh, store])
  const explore = (as: Role = role ?? 'paravet') => { token.current++; setBusy(false); setAt(-1); dot.current!.style.opacity = '0'; fresh(as, '/') }
  useEffect(() => { if (first.current && touring) { first.current = false; const t = setTimeout(() => void open(0, false), 420); return () => { clearTimeout(t); first.current = true } } }, [])
  // Touching the app takes over from the demo. The arrow keys move it on.
  useEffect(() => {
    if (!touring) return
    const take = (e: Event) => { if (e.isTrusted && !bar.current!.contains(e.target as Node) && token.current) { token.current++; setBusy(false); dot.current!.style.opacity = '0' } }
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select, dialog, [contenteditable]')) return; if (e.key === 'ArrowRight' && at < STOPS.length - 1) void open(at + 1); else if (e.key === 'ArrowLeft' && at > 0) void open(at - 1) }
    addEventListener('pointerdown', take, true); addEventListener('keydown', key); return () => { removeEventListener('pointerdown', take, true); removeEventListener('keydown', key) }
  }, [touring, at, open])
  useLayoutEffect(() => { document.documentElement.classList.toggle('touring', touring) }, [touring])
  const restart = () => { fresh(role ?? 'paravet', '/'); setAgain(true); setTimeout(() => setAgain(false), 1600) }
  const people = <div className="g-roles" role="group" aria-label="Use the app as">{ROLES.map(r => <button key={r} type="button" aria-pressed={!touring && role === r} onClick={() => { if (touring) explore(r); else { discardUnsaved(); signInAs(r); go('/', true) } }}>{roleName(r)}</button>)}</div>
  return <aside ref={bar} className={cx('guide', touring ? 'is-tour' : 'is-free')} aria-label="Demo">
    {touring ? <>
      <ol className="g-line" style={{ '--at': at / (STOPS.length - 1) } as React.CSSProperties}>{STOPS.map((x, i) => <li key={x.title} className={cx(i < at && 'is-done', i === at && 'is-now')}><button type="button" aria-label={`Stop ${i + 1}: ${x.title}`} aria-current={i === at ? 'step' : undefined} onClick={() => void open(i)}><i /></button></li>)}</ol>
      <div className="g-say" role="status"><div key={at}><p className="g-title">{s.title}</p><p>{s.text}</p></div></div>
      <div className="g-act">{last ? people : <><span className={cx('g-who', busy && 'is-busy')} key={s.as}>{roleName(s.as)}</span><button type="button" className="g-quiet" disabled={busy} onClick={() => void open(at)}>Replay</button></>}
        {at > 0 && <button type="button" className="g-quiet g-back" onClick={() => void open(at - 1)}>Back</button>}
        {last ? <button type="button" className="g-quiet" onClick={() => void open(0)}>Play it again</button> : <button ref={next} type="button" className="g-next" onClick={() => void open(at + 1)}><span>Next</span><Icon n="next" size={16} /></button>}
        {!last && <button type="button" className="g-x" aria-label="Leave the guided demo and explore" onClick={() => explore()}><Icon n="close" size={16} /></button>}</div>
    </> : <><p className="g-note">Invented records</p>{people}<div className="g-act"><button type="button" className="g-quiet g-reset" onClick={restart}>{again ? <><Icon n="tick" size={16} />Reset</> : 'Start again'}</button><button type="button" className="g-next" onClick={() => void open(0)}>Guided demo</button></div><span className="sr" role="status">{again && 'Every record is back to where it started'}</span></>}
    <i ref={dot} className="g-hand" aria-hidden />
  </aside>
}
