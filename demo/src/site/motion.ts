/* The page's movement, with the browser's own animation tools. Everything on the page is complete and readable
   without it: this only adds, and adds nothing for people who ask for less motion. */
export const MOVES = matchMedia('(prefers-reduced-motion: no-preference)')
const EASE = 'cubic-bezier(.2,.7,.2,1)', BACK = 'cubic-bezier(.3,1.5,.5,1)'
const TONES: Record<string, [string, string]> = { sky: ['#8fd0ff', '#0f2536'], coat: ['#1b2228', '#fff'], marigold: ['#ffb800', '#0f2536'], white: ['#f7f9fb', '#0f2536'], ink: ['#0f2536', '#fff'] }
const all = <T extends Element = HTMLElement>(q: string, el: ParentNode) => [...el.querySelectorAll<T>(q)]
const one = <T extends Element = HTMLElement>(q: string, el: ParentNode) => el.querySelector<T>(q)!

/** Remembers where each item is, and returns a function that glides them from there to where they end up. */
export function flipNext(list: HTMLElement) {
  if (!MOVES.matches) return () => {}
  const before = new Map(([...list.children] as HTMLElement[]).map(el => [el, el.getBoundingClientRect()]))
  return () => {
    let i = 0
    for (const [el, a] of before) {
      const b = el.getBoundingClientRect()
      if (!b.width) continue
      el.animate([{ translate: `${a.left - b.left}px ${a.top - b.top}px`, scale: String(a.width / b.width), transformOrigin: '0 0' }, { translate: '0 0', scale: '1', transformOrigin: '0 0' }], { duration: 750, delay: i++ * 14, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'backwards' })
    }
  }
}

/** Runs once, the first time most of the element is on screen. */
function once(el: Element, run: () => void, watchers: IntersectionObserver[], amount = .25) {
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); run() } }, { threshold: amount })
  o.observe(el)
  watchers.push(o)
}

export interface Stage { onSort: () => void; onWritten: (n: number) => void }

/** The one hook for React. Returns how to take everything away again. */
export function direct(root: HTMLElement, stage: Stage) {
  const watchers: IntersectionObserver[] = [], timers: number[] = [], running: Animation[] = []
  const later = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)) }
  const play = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) => { const a = el.animate(frames, { easing: EASE, fill: 'backwards', ...o }); running.push(a); return a }
  const rise = (el: Element, delay = 0, y = 36) => play(el, [{ opacity: 0, translate: `0 ${y}px` }, { opacity: 1, translate: '0 0' }], { duration: 650, delay })
  /** Hidden until it is reached, then it rises. Nothing stays hidden if the observer never fires: print and no-motion skip this. */
  const reveal = (el: HTMLElement, run: () => void, amount?: number) => { el.style.visibility = 'hidden'; once(el, () => { el.style.visibility = ''; run() }, watchers, amount) }

  /* The bar takes the colour of the chapter under it. */
  const bar = one('.bar', root)
  for (const s of all('[data-tone]', root)) {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { const t = TONES[s.dataset.tone!]; bar.style.setProperty('--bar-bg', t[0]); bar.style.setProperty('--bar-ink', t[1]) } }, { rootMargin: '-36px 0px -92% 0px' })
    o.observe(s)
    watchers.push(o)
  }
  all('[data-name]', root).forEach((n, i) => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) stage.onWritten(i + 1) }, { rootMargin: '0px 0px -30% 0px' }); o.observe(n); watchers.push(o) })

  const stop = () => { watchers.forEach(o => o.disconnect()); timers.forEach(clearTimeout); running.forEach(a => a.cancel()); all<HTMLElement>('[style*="visibility"]', root).forEach(el => { el.style.visibility = '' }) }
  if (!MOVES.matches) { stage.onSort(); return stop }

  /* 1. The line, the row, the order. */
  all('.hero h1 > span, .hero-side', root).forEach((el, i) => rise(el, 80 + i * 140, 48))
  const dogs = one<HTMLElement>('.dogs', root)
  all('li', dogs).forEach((li, i) => play(li, [{ opacity: 0, scale: '.4' }, { opacity: 1, scale: '1' }], { duration: 500, delay: 500 + i * 60, easing: BACK }))
  once(dogs, () => later(1600, stage.onSort), watchers, .2)

  /* 2. One stop: the note is typed, saved, and the next animal opens. */
  const panel = one('[data-panel]', root), typed = one('[data-typed=bruno]', root), note = typed.textContent ?? '', card = one('[data-card=bruno]', root), fresh = one('[data-new]', root), count = one('[data-count]', root), save = one('[data-save]', root), press = one('.press', root)
  typed.textContent = ''
  once(panel, () => {
    rise(panel, 0, 90)
    for (let i = 1; i <= note.length; i++) later(900 + i * 45, () => { typed.textContent = note.slice(0, i) })
    later(1300 + note.length * 45, () => {
      play(press, [{ opacity: 0, scale: '1.8' }, { opacity: .75, scale: '1', offset: .5 }, { opacity: 0, scale: '1.7' }], { duration: 700 })
      play(save, [{ scale: '1' }, { scale: '.95' }, { scale: '1' }], { duration: 300, delay: 260 })
    })
    later(1900 + note.length * 45, () => {
      fresh.style.display = 'flex'
      play(fresh, [{ opacity: 0, translate: '0 24px' }, { opacity: 1, translate: '0 0' }], { duration: 500 })
      play(one('.dot', fresh), [{ scale: '0', rotate: '-90deg' }, { scale: '1', rotate: '0deg' }], { duration: 450, delay: 200, easing: BACK })
      card.style.display = 'none'
      play(one('[data-card=tuffy]', root), [{ translate: '40px 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 450 })
      save.classList.add('is-next')
      count.textContent = String(Number(count.textContent) + 1)
    })
  }, watchers, .5)
  all('.stop .cap', root).forEach(el => reveal(el, () => rise(el)))
  const match = one('[data-match]', root)
  reveal(match, () => {
    all<SVGPathElement>('.points path', match).forEach((p, i) => { const n = p.getTotalLength(); play(p, [{ strokeDasharray: `${n}`, strokeDashoffset: `${n}` }, { strokeDasharray: `${n}`, strokeDashoffset: '0' }], { duration: 600, delay: 300 + i * 300 }) })
    all('.pt, .points circle', match).forEach((el, i) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 500 + i * 160 }))
    rise(match)
  })

  /* 3. Two people, one record. */
  const slips = one('.slips', root)
  reveal(slips, () => {
    play(one('[data-slip=them]', root), [{ translate: '30vw 0', rotate: '7deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 800 })
    play(one('[data-slip=you]', root), [{ translate: '-30vw 0', rotate: '-7deg' }, { translate: '4% 0', rotate: '1.5deg', offset: .8 }, { translate: '0 0', rotate: '0deg' }], { duration: 1200 })
    all('.stamp', slips).forEach((el, i) => play(el, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: 400, delay: i ? 700 : 1500 }))
  }, .3)

  /* 4. Six days, then a doctor. */
  const days = one('.days', root)
  reveal(days, () => all('li', days).forEach((li, i) => play(li, [{ opacity: 0, translate: '-32px 0' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: i * 380 })), .4)

  /* 5 to 8. */
  all('.clash h2, .six .cap, .ask-head h2, .ask-head p, [data-rise]', root).forEach(el => reveal(el, () => rise(el), .2))
  const field = one('.field', root)
  reveal(field, () => all('li', field).forEach((li, i) => play(li, [{ scale: '0', rotate: `${(i % 5) * 6 - 12}deg` }, { scale: '1', rotate: '0deg' }], { duration: 550, delay: i * 45, easing: BACK })), .15)
  for (const n of all('[data-name]', root)) reveal(n, () => {
    play(one('strong', n), [{ translate: '46px 0', color: '#6f8b9f' }, { translate: '0 0', color: '#fff' }], { duration: 550 })
    play(one('.dot', n), [{ scale: '.4' }, { scale: '1' }], { duration: 450, easing: BACK })
    play(one(':scope > span:last-child', n), [{ opacity: 0, translate: '20px 0' }, { opacity: 1, translate: '0 0' }], { duration: 450, delay: 120 })
  }, .6)
  for (const f of all('[data-fact]', root)) reveal(f, () => {
    rise(f, 0, 24)
    all<SVGPathElement>('path:not(.d-fade):not([class*=d-dot])', f).forEach((p, i) => { const n = p.getTotalLength(); play(p, [{ strokeDasharray: `${n}`, strokeDashoffset: `${n}` }, { strokeDasharray: `${n}`, strokeDashoffset: '0' }], { duration: 750, delay: 150 + i * 200 }) })
    all('.d-dot', f).forEach((d, i) => play(d, [{ scale: '0' }, { scale: '1' }], { duration: 400, delay: 700 + i * 120, easing: BACK }))
  })
  const tablet = one('[data-tablet]', root)
  if (tablet.offsetParent) reveal(tablet, () => play(tablet, [{ translate: '0 100px', scale: '.92' }, { translate: '0 0', scale: '1' }], { duration: 800 }), .1)
  return stop
}
