import { createElement, useLayoutEffect, useRef, useState, type RefObject } from 'react'

const MOVES = matchMedia('(prefers-reduced-motion: no-preference)'), EASE = 'cubic-bezier(.2, .7, .2, 1)'
/** When a list is put in a new order, each row travels to its new place, so nobody loses the animal they were looking at. */
export function useRearrange(list: RefObject<HTMLElement | null>, sig: string) {
  const old = useRef(new Map<string, number>()), was = useRef(sig)
  useLayoutEffect(() => {
    const now = new Map<string, number>(), moved = was.current !== sig && old.current.size > 0 && MOVES.matches; was.current = sig
    for (const el of list.current?.querySelectorAll<HTMLElement>(':scope > [data-k]') ?? []) {
      const k = el.dataset.k!, y = el.offsetTop, from = old.current.get(k); now.set(k, y)
      if (!moved) continue
      if (from === undefined) el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE })
      else if (from !== y) el.animate([{ transform: `translateY(${from - y}px)` }, { transform: 'none' }], { duration: 320, easing: EASE })
    }
    old.current = now
  })
}
/** The marker for "you are here" slides along the route instead of jumping. */
export function useGlide(list: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => { const g = list.current?.querySelector<HTMLElement>('.glide'), h = list.current?.querySelector<HTMLElement>('.is-here'); if (!g) return; g.style.opacity = h ? '1' : '0'; if (h) { g.style.transform = `translateY(${h.offsetTop}px)`; g.style.height = h.offsetHeight + 'px' } })
}
/** Set only after the server has confirmed a save, so the tick is never drawn early. */
let done = { id: '', at: 0 }
export const stamp = (id: string) => { done = { id, at: Date.now() } }
export const isFresh = (id: string) => done.id === id && Date.now() - done.at < 1500
let walked = false
export const firstWalk = () => { const f = !walked; walked = true; return f }

/** One underline that slides to the chosen item, for the main menu and the tabs of a record. */
export function useUnder(box: RefObject<HTMLElement | null>, on: string) {
  useLayoutEffect(() => {
    const el = box.current!, place = () => { const h = el.querySelector<HTMLElement>(on); el.style.setProperty('--uo', h ? '1' : '0'); if (h) { el.style.setProperty('--ux', h.offsetLeft + 'px'); el.style.setProperty('--uw', String(h.offsetWidth)) } }
    place(); const o = new ResizeObserver(place); o.observe(el); return () => o.disconnect()
  })
}
/** A number that rolls to its next value. It never animates on first sight, only when it really changes. */
export function Roll({ v }: { v: number }) {
  const [last, set] = useState({ v, up: 0 })
  if (last.v !== v) set({ v, up: v > last.v ? 1 : -1 })
  return createElement('span', { className: 'roll' + (last.up ? last.up > 0 ? ' is-up' : ' is-down' : '') }, createElement('span', { key: v }, v))
}
