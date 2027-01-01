/* Real paths in the working app, which sits under a prefix that screens never see. The public demo is one
   static page, so it keeps its address after '#'. */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type AnchorHTMLAttributes } from 'react'

let hash = false, embedded = false, base = ''
export function configureRouter(o: { hash?: boolean; embedded?: boolean; base?: string }) { hash = !!o.hash; embedded = !!o.embedded; base = o.base ?? '' }
const under = (path: string) => (base && (path === base || path.startsWith(base + '/')) ? path.slice(base.length) || '/' : path)
const current = () => (hash ? location.hash.replace(/^#/, '') || '/' : under(location.pathname) + location.search)
/** The address bar's form of a screen address. */
const address = (to: string) => (hash ? '#' + to : !base ? to : to === '/' ? base : to.startsWith('/?') ? base + to.slice(1) : base + to)
const EVENT = 'rounds:route'
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(l => l())

/* ── Unsaved text asks before it is left behind ── */
const drafts = new Set<object>()
const mayLeave = () => { if (drafts.size && !window.confirm('You have unsaved changes. Leave without saving?')) return false; drafts.clear(); return true }
/** For a demo that starts again on purpose. A working screen never calls this. */
export const discardUnsaved = () => drafts.clear()
/** Asks before leaving while there is unsaved text. Call the result once the text is saved. */
export function useUnsavedGuard(dirty: boolean) {
  const [me] = useState(() => ({}))
  useEffect(() => {
    if (!dirty) return
    drafts.add(me)
    const warn = (e: BeforeUnloadEvent) => { if (drafts.has(me)) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => { drafts.delete(me); removeEventListener('beforeunload', warn) }
  }, [dirty, me])
  return useCallback(() => { drafts.delete(me) }, [me])
}

let here = '', listening = false
const write = (to: string, replace: boolean) => { history[replace ? 'replaceState' : 'pushState'](null, '', address(to)) }
function listen() {
  if (listening) return
  listening = true; here = current()
  // Back, Forward and typed addresses ask too.
  const moved = () => {
    const now = current()
    if (now === here) return
    if (!mayLeave()) { write(here, false); return }
    here = now; changed()
  }
  addEventListener('popstate', moved); addEventListener('hashchange', moved); addEventListener(EVENT, () => { here = current(); changed() })
}
export function go(to: string, replace = false) {
  listen()
  if (current() === to || !mayLeave()) return
  write(to, replace); dispatchEvent(new Event(EVENT))
}
export interface Route { path: string; parts: string[]; query: URLSearchParams }
export function useRoute(): Route {
  const at = useSyncExternalStore(l => { listen(); listeners.add(l); return () => { listeners.delete(l) } }, current)
  return useMemo(() => { const [path, q = ''] = at.split('?'); return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(q) } }, [at])
}
export function Link({ to, onClick, ...p }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={address(to)} {...p} onClick={e => { onClick?.(e); if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(to) }} />
}
/** Like scrollIntoView, but it never moves the page this app may be shown inside. */
export function bring(el: Element | null | undefined, block: 'start' | 'center' | 'nearest' = 'nearest', behavior: ScrollBehavior = 'auto') {
  if (!el) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) behavior = 'auto'
  if (!embedded) return el.scrollIntoView({ block, behavior })
  for (let p = el.parentElement; p; p = p.parentElement) {
    const page = p === document.documentElement || p === document.body, o = getComputedStyle(p).overflowY
    if (!page && (!/auto|scroll/.test(o) || p.scrollHeight <= p.clientHeight)) continue
    const r = el.getBoundingClientRect(), b = page ? { top: 0, bottom: innerHeight } : p.getBoundingClientRect(), up = r.top - b.top, down = r.bottom - b.bottom
    const by = block === 'start' ? up - parseFloat(getComputedStyle(el).scrollMarginTop || '0') : block === 'center' ? (up + down) / 2 : up < 0 ? up : down > 0 ? down : 0
    if (by) (page ? window : p).scrollBy({ top: by, behavior })
    if (page) return
  }
}
