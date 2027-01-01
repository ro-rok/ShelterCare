/* The working app: sign-in, then one shell around every screen. Both the real app and the public demo render
   this; they differ only in the Api and pictures handed to AppRoot. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
// The design's two typefaces, served with the app: nothing is fetched from a font service.
import '@fontsource-variable/bricolage-grotesque/index.css'
import '@fontsource-variable/hanken-grotesk/index.css'
import '../kit/kit.css'
import './app.css'
import './move.css'
import './micro.css'
import { ROLE_LABEL, type Permission } from '../model'
import { cx, Dialog, go, Link, LoadProblem, Problem, useApp, useMedia, useRoute, useScreen, useSignIn } from '../kit'
import { useDraftOwner } from './drafts'
import { useUnder } from './move'
import { Dot, Icon } from './parts'
import { Round } from './round'
import { CaseScreen } from './case'
import { Register } from './register'
import { Admit } from './admit'
import { Audit, Notifications, Staff } from './admin'

const NAV: { to: string; id: string; label: string; need?: Permission }[] = [
  { to: '/', id: 'today', label: 'Round' }, { to: '/dogs', id: 'register', label: 'Register' }, { to: '/admit', id: 'admit', label: 'Admit', need: 'case:admit' },
  { to: '/notifications', id: 'notifications', label: 'Notifications', need: 'notification:manage' }, { to: '/staff', id: 'staff', label: 'Staff', need: 'staff:manage' }, { to: '/audit', id: 'audit', label: 'Security log', need: 'audit:admin' },
]
/** Addresses of the earlier interface still work. */
const OLD: Record<string, string> = { '/login': '/', '/users/paravets': '/staff', '/users/new-paravet': '/staff', '/register': '/dogs' }

export interface SignInHelp { email?: string; password?: string; extra?: ReactNode }
export function Shell({ signIn }: { signIn?: SignInHelp }) {
  const { session, actor, can, api, fault, refresh } = useApp(), r = useRoute(), wide = useMedia('(min-width: 1000px)'), [more, setMore] = useState(false), [leaving, setLeaving] = useState(false)
  useDraftOwner(actor?.id ?? null)
  const old = actor ? OLD[r.path] : undefined
  useEffect(() => { if (old) go(old, true) }, [old])
  if (session === 'resolving') return <div className="resolving" role="status">Checking your access</div>
  if (session === 'unreachable') return <main className="page plain" data-testid="screen-unreachable"><h1 className="title">ShelterCare cannot check your access</h1><LoadProblem error={fault!} reload={() => void refresh()} /></main>
  if (!actor) return <SignIn help={signIn} />
  const out = async () => {
    setLeaving(true)
    try { await api.logout() } finally { setLeaving(false); setMore(false); void refresh() }
  }
  const at = '/' + (r.parts[0] ?? ''), items = NAV.filter(n => !n.need || can(n.need)), known = NAV.find(n => n.to === at), first = wide ? items : items.slice(0, 3), rest = wide ? [] : items.slice(3)
  const item = (n: (typeof NAV)[number], close?: boolean) => <Link key={n.id} to={n.to} data-testid={'nav-' + n.id} aria-current={at === n.to ? 'page' : undefined} onClick={close ? () => setMore(false) : undefined}>{n.label}</Link>
  const screen = at === '/dogs' && r.parts[1] ? <CaseScreen key={r.parts[1]} id={r.parts[1]} /> : at === '/' || old ? <Round />
    : known?.need && !can(known.need) ? <Forbidden /> : at === '/dogs' ? <Register /> : at === '/admit' ? <Admit />
    : at === '/notifications' ? <Notifications /> : at === '/staff' ? <Staff /> : at === '/audit' ? <Audit /> : <Missing />
  return <div key={actor.id} className={cx('shell', 'at-' + (at === '/dogs' && r.parts[1] ? 'case' : r.parts[0] ?? 'round'))}>
    <header className="top"><Link to="/" className="brand" aria-label="ShelterCare, today's round"><img src="/sheltercare-mark.png" alt="" width="28" height="28" /><span>ShelterCare</span></Link>
      <Menu>{first.map(n => item(n))}</Menu>
      {wide ? <div className="me"><span>{actor.name}</span><button type="button" className="btn-text" disabled={leaving} onClick={() => void out()}>Sign out</button></div>
        : <button type="button" className="top-more" onClick={() => setMore(true)} aria-haspopup="dialog" aria-label={`More: ${actor.name}`}><Icon n="more" size={22} /></button>}</header>
    {!wide && <Dialog open={more} onClose={() => setMore(false)} title={actor.name} className="sheet"><p className="soft">{ROLE_LABEL[actor.role]}</p><div className="more">{rest.map(n => item(n, true))}<button type="button" disabled={leaving} onClick={() => void out()}>Sign out</button></div></Dialog>}
    <main>{screen}</main>
  </div>
}
function Menu({ children }: { children: ReactNode }) { const box = useRef<HTMLElement>(null); useUnder(box, '[aria-current]'); return <nav ref={box} className="under" aria-label="Main">{children}</nav> }
function SignIn({ help }: { help?: SignInHelp }) {
  const s = useSignIn(help), h = useScreen('Sign in'), busy = s.write.state === 'saving'
  return <main className="login" data-testid="screen-login"><div className="login-in">
    <p className="login-brand"><img src="/sheltercare-mark.png" alt="" width="36" height="36" />ShelterCare</p>
    <ol className="route login-route"><li className="st is-here is-open"><Dot mark="day" here />
      <form className="stop login-form" onSubmit={s.submit} noValidate><h1 ref={h}>Sign in</h1>
        <div className="k-field"><label htmlFor="em">Email</label><input id="em" type="email" autoComplete="username" value={s.email} onChange={e => s.setEmail(e.target.value)} /></div>
        <div className="k-field"><label htmlFor="pw">Password</label><input id="pw" type="password" autoComplete="current-password" value={s.pass} onChange={e => s.setPass(e.target.value)} /></div>
        <Problem write={s.write} /><button className="btn" disabled={busy || s.write.wait > 0 || !s.email || !s.pass}>{busy ? 'Signing in' : s.write.wait > 0 ? `Try again in ${s.write.wait} s` : 'Sign in'}</button></form></li>
      <li className="st is-wait"><Dot mark="day" /><p>Today&apos;s round opens next.</p></li></ol>
    {help?.extra}
  </div></main>
}
function Forbidden() { const h = useScreen('Not available'), { role } = useApp(); return <div className="page plain" data-testid="screen-forbidden"><h1 className="title" ref={h}>This page is for administrators</h1><p>You are signed in as {role === 'admin' ? 'an' : 'a'} {ROLE_LABEL[role!].toLowerCase()}. Nothing on this page was loaded. An administrator can open it, or change what your account may do.</p><Link to="/" className="btn">Back to the round</Link></div> }
function Missing() { const h = useScreen('Page not found'); return <div className="page plain"><h1 className="title" ref={h}>There is no page at this address</h1><p>The link may be mistyped or out of date.</p><Link to="/" className="btn">Back to the round</Link></div> }
