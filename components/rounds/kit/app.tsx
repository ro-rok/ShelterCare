/* Who is using the app, and how screens read and write. Nothing protected renders until the server has
   said who this is. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ApiError, type Api } from '../model/api'
import { can, type Permission } from '../model/rules'
import type { Case, CaseView, Staff } from '../model/types'

/** How an animal is shown: its photo in the working app, an identification drawing in the demo. */
export type Picture = (c: Case, view: 'head' | 'body', title?: string) => ReactNode
interface Value {
  api: Api
  actor: Staff | null
  session: 'resolving' | 'unreachable' | 'signed-out' | 'signed-in'
  /** Why the session could not be read. */
  fault: ApiError | null
  picture: Picture
  /** The demo offers invented files, so a visitor never has to pick one of their own. */
  sample?: (kind: 'image' | 'pdf') => File
  refresh: () => Promise<void>
  signedIn: (who: Staff) => void
}
const Ctx = createContext<Value | null>(null)

export const asError = (e: unknown, fallback: string) => (e instanceof ApiError ? e : new ApiError(500, 'UNAVAILABLE', fallback))

export function AppRoot({ api, picture, sample, children }: { api: Api; picture: Picture; sample?: Value['sample']; children: ReactNode }) {
  const [state, set] = useState<{ session: Value['session']; actor: Staff | null; fault: ApiError | null }>({ session: 'resolving', actor: null, fault: null })
  const refresh = useCallback(async () => {
    try { const who = await api.session(); set({ session: who ? 'signed-in' : 'signed-out', actor: who, fault: null }) }
    catch (e) {
      const fault = asError(e, 'Your access could not be checked.')
      set(p => (fault.status === 401 ? { session: 'signed-out', actor: null, fault: null } : p.session === 'signed-in' ? p : { session: 'unreachable', actor: null, fault }))
    }
  }, [api])
  const signedIn = useCallback((who: Staff) => set({ session: 'signed-in', actor: who, fault: null }), [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => api.onSignedOut(() => set({ session: 'signed-out', actor: null, fault: null })), [api])
  return <Ctx.Provider value={{ api, picture, sample, refresh, signedIn, ...state }}>{children}</Ctx.Provider>
}
export function useApp() {
  const app = useContext(Ctx)
  if (!app) throw new Error('AppRoot is missing')
  const role = app.actor?.role ?? null
  return { ...app, role, can: (p: Permission) => can(role, p) }
}

/* ── Reads ── */
export type Read<T> = { status: 'loading'; data?: T; error?: undefined; reload: () => void } | { status: 'ready'; data: T; error?: undefined; reload: () => void } | { status: 'error'; data?: T; error: ApiError; reload: () => void }
/** live: also read again after any confirmed write. Leave it off on a case screen, so a stale record stays visible until the person reconciles it. */
export function useRead<T>(fn: (api: Api) => Promise<T>, deps: unknown[], opts: { live?: boolean; skip?: boolean } = {}): Read<T> {
  const { api, actor, refresh } = useApp()
  const revision = useSyncExternalStore(api.subscribe, api.revision, api.revision)
  const [s, set] = useState<{ status: 'loading' | 'ready' | 'error'; data?: T; error?: ApiError }>({ status: 'loading' })
  const [n, bump] = useState(0), f = useRef(fn)
  useEffect(() => { f.current = fn })
  const key = JSON.stringify(deps), last = useRef(key)
  useEffect(() => {
    if (opts.skip) return
    let live = true
    const same = last.current === key; last.current = key
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows loading only when the question changes
    set(p => (same && p.status === 'ready' ? p : { status: 'loading', data: same ? p.data : undefined }))
    f.current(api).then(data => { if (live) set({ status: 'ready', data }) }, e => {
      if (!live) return
      const error = asError(e, 'Something went wrong while loading.')
      set({ status: 'error', error })
      // A refusal can mean the role changed since sign-in.
      if (error.status === 403) void refresh()
    })
    return () => { live = false }
  }, [key, n, api, actor?.id, opts.live ? revision : 0, opts.skip, refresh])
  return { ...s, reload: useCallback(() => { bump(x => x + 1) }, []) } as Read<T>
}
export const useCase = (id: string) => useRead<CaseView>(api => api.getCase(id), [id])

/* ── Writes ── */
export interface Write { state: 'idle' | 'saving' | 'saved' | 'error'; error: ApiError | null; wait: number; run: <T>(fn: (api: Api) => Promise<T>) => Promise<{ value: T } | undefined>; reset: () => void }
/** One request at a time. "saved" appears only after the server confirms it. `run` answers only on success. */
export function useWrite(): Write {
  const { api, refresh } = useApp()
  const [s, set] = useState<{ state: Write['state']; error: ApiError | null }>({ state: 'idle', error: null }), [left, setLeft] = useState(0), busy = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (left > 0) { const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t) } }, [left])
  return {
    ...s, wait: left, reset: () => set({ state: 'idle', error: null }),
    run: async fn => {
      if (busy.current || left > 0) return
      busy.current = true; set({ state: 'saving', error: null })
      try { const value = await fn(api); if (alive.current) set({ state: 'saved', error: null }); return { value } }
      catch (e) {
        const error = asError(e, 'Something went wrong. Check the record before trying again.')
        if (alive.current) { set({ state: 'error', error }); if (error.details.retryAfter) setLeft(error.details.retryAfter) }
        if (error.status === 403) void refresh()
      }
      finally { busy.current = false }
    },
  }
}

/** Moves focus to the new screen's heading and names the page after navigation. */
export function useScreen(title: string) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => { document.title = `${title} · ShelterCare`; if (ref.current && document.activeElement?.tagName !== 'INPUT') { ref.current.tabIndex = -1; ref.current.focus({ preventScroll: true }) } }, [title])
  return ref
}
export const useMedia = (q: string) => useSyncExternalStore(l => { const m = matchMedia(q); m.addEventListener('change', l); return () => m.removeEventListener('change', l) }, () => matchMedia(q).matches, () => false)
export function Portrait({ record, view = 'head', title }: { record: Case; view?: 'head' | 'body'; title?: string }) {
  return <>{useApp().picture(record, view, title)}</>
}
