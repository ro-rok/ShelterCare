import gsap from 'gsap'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { Flip } from 'gsap/Flip'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin, Flip, MotionPathPlugin)
/** Staged motion runs only for people who have not asked for less of it, on a screen tall enough to hold a scene.
 *  Everyone else (reduced motion, a phone on its side, strong zoom) gets the complete still page. */
export const MOVES = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 540px)')
const TONES: Record<string, [string, string]> = { sky: ['#8fd0ff', '#0f2536'], coat: ['#1b2228', '#fff'], marigold: ['#ffb800', '#0f2536'], white: ['#f7f9fb', '#0f2536'], ink: ['#0f2536', '#fff'] }
const TOTAL = 13, U = 240, R = 330, DOG = 212
type TL = gsap.core.Timeline
const $$ = <T extends Element = HTMLElement>(q: string, el: ParentNode) => [...el.querySelectorAll<T>(q)], $ = <T extends Element = HTMLElement>(q: string, el: ParentNode) => el.querySelector<T>(q)!

/** The one hook for React. Builds the page's motion, rebuilds it when the width changes, and takes it all away again. */
export function direct(root: HTMLElement) {
  let ctx: gsap.Context | undefined, width = innerWidth, wait = 0, off = false
  const make = () => { if (off) return; ctx?.revert(); document.documentElement.classList.toggle('mo', MOVES.matches); ctx = gsap.context(() => build(root, MOVES.matches), root); document.documentElement.classList.add('ready'); ScrollTrigger.refresh() }
  const resize = () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(wait); wait = window.setTimeout(make, 180) }
  void document.fonts.ready.then(make); addEventListener('resize', resize); MOVES.addEventListener('change', make)
  return () => { off = true; ctx?.revert(); removeEventListener('resize', resize); MOVES.removeEventListener('change', make) }
}

/** The register rearranges itself around the answer. */
export function flipNext(list: HTMLElement) {
  if (!MOVES.matches) return () => {}
  const state = Flip.getState(list.children)
  return () => { Flip.from(state, { duration: .75, ease: 'power3.inOut', scale: true, stagger: .014 }) }
}

const strokes = (el: ParentNode) => $$<SVGPathElement>('path[stroke]', el)
/** Puts a drawing back to blank paper. draw() then does what a person does: outline first, coat and marks after. */
function blank(el: ParentNode) { gsap.set(strokes(el), { drawSVG: '0%' }); gsap.set($$('path, ellipse, circle', el), { fillOpacity: 0 }) }
function draw(tl: TL, el: ParentNode, at: number | string, d: number) {
  const s = strokes(el); tl.to(s, { drawSVG: '100%', duration: d, stagger: d * .08, ease: 'power1.inOut' }, at).to($$('path, ellipse, circle', el), { fillOpacity: 1, duration: d * .45, stagger: d * .02, ease: 'none' }, typeof at === 'number' ? at + d * .72 : at)
}

function build(root: HTMLElement, moves: boolean) {
  const W = root.clientWidth, phone = W < 760, bar = $('.bar', root), tally = $('.tally', root), count = $('[data-tally]', root)
  let shown = -1, named = 0
  const tone = (t: string) => { bar.style.setProperty('--bar-bg', TONES[t][0]); bar.style.setProperty('--bar-ink', TONES[t][1]) }
  const wrote = (n: number) => { if (n === shown) return; const was = shown; shown = n; if (shown > 0 && MOVES.matches) count.animate([{ transform: `translateY(${n > was ? 70 : -70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' }); count.textContent = String(n); tally.style.setProperty('--n', String(n / TOTAL)) }
  const scene = (n: string) => $(`[data-scene=${n}]`, root)
  wrote(4)
  for (const s of $$('[data-scene]', root)) ScrollTrigger.create({ trigger: s, start: 'top 36px', end: 'bottom 36px', onToggle: t => t.isActive && tone(s.dataset.tone!) })
  $$('[data-name]', root).forEach((n, i) => ScrollTrigger.create({ trigger: n, start: 'center 62%', onEnter: () => { named = i + 1; wrote(Math.max(7, i + 1)) }, onLeaveBack: () => { named = i; wrote(Math.max(7, i)) } }))
  if (!moves) return

  const film = (n: string, tl: TL, onUpdate?: (t: number) => void) => ScrollTrigger.create({ trigger: scene(n), start: 'top top', end: 'bottom bottom', scrub: .5, animation: tl.eventCallback('onUpdate', () => onUpdate?.(tl.time())) })
  /** A film trails the scroll a little, so it must not take back a name the reader has already passed. */
  const filmed = (n: number) => { if (!named) wrote(n) }
  /** Captions turn like a line of type being replaced: old lines leave upward, new ones follow. */
  const caps = (el: ParentNode) => {
    const all: Record<string, { lines: Element[]; more: Element | null }> = {}
    for (const c of $$('[data-cap]', el)) { const s = new SplitText($('h2', c), { type: 'lines', mask: 'lines', linesClass: 'l', aria: 'none' }); all[c.dataset.cap!] = { lines: s.lines, more: $('.cap-more', c) }; gsap.set(s.lines, { yPercent: 135 }); if (all[c.dataset.cap!].more) gsap.set(all[c.dataset.cap!].more, { opacity: 0, y: 26 }) }
    return {
      in: (tl: TL, n: string, at: number) => { tl.to(all[n].lines, { yPercent: 0, duration: .5, stagger: .07, ease: 'power3.out' }, at); if (all[n].more) tl.to(all[n].more, { opacity: 1, y: 0, duration: .35, ease: 'power2.out' }, at + .22) },
      out: (tl: TL, n: string, at: number) => { tl.to(all[n].lines, { yPercent: -135, duration: .4, stagger: .04, ease: 'power2.in' }, at); if (all[n].more) tl.to(all[n].more, { opacity: 0, y: -18, duration: .25, ease: 'power1.in' }, at) },
    }
  }

  /* ── 1. The walk ── */
  {
    const s = scene('walk'), view = $('.view', s), H = view.clientHeight, world = $('[data-world]', s), ground = $<SVGPathElement>('[data-ground]', s), dogs = $$('[data-dog]', s), iris = $('.iris', s), c = caps(s)
    const cols = phone ? 4 : W >= 900 ? 7 : 5, rows = Math.ceil(TOTAL / cols), m = phone ? 18 : 56
    const slot = (i: number) => { const r = Math.floor(i / cols), k = i % cols; return { x: (r % 2 ? cols - 1 - k : k) * U, y: r * R } }
    let d = 'M-3000 0'; for (let r = 0; r < rows; r++) { const dir = r % 2 ? -1 : 1, y = r * R, e = dir > 0 ? (cols - 1) * U + 112 : -112; d += r === rows - 1 ? ` H${dir * 7000}` : ` H${e - dir * 80} Q${e} ${y} ${e} ${y + 80} V${y + R - 80} Q${e} ${y + R} ${e - dir * 80} ${y + R}` }
    ground.setAttribute('d', d)
    const cam = (cx: number, cy: number, z: number, fx: number, fy: number) => ({ x: W * fx - cx * z, y: H * fy - cy * z, scale: z })
    const bi = dogs.findIndex(x => x.dataset.dog === 'bruno'), b = slot(bi), hy = view.getBoundingClientRect().top, sideY = $('.hero-side', s).getBoundingClientRect().top - hy, headY = $('.hero h1', s).getBoundingClientRect().bottom - hy, line = phone ? Math.min(H * .69, sideY - 18) : H * .93, z0 = phone ? Math.min(W * .86 / DOG, (line - headY - 6) / 172) : Math.min(W * .56, H * .8) / DOG, z1 = Math.min((W - 2 * m) / (cols * U), H * (phone ? H < 740 ? .53 : .62 : .54) / (rows * R))
    const wide = cam((cols - 1) * U / 2, (rows - 1) * R, z1, .5, rows > 1 ? .9 : .82), at = (i: number) => slot(+dogs[i].dataset.to!), home = at(bi)
    const near = cam(phone ? (slot(4).x + slot(5).x) / 2 : slot(cols === 7 ? 5 : 6).x, cols === 7 ? 0 : R, phone ? W / (2.15 * U) : Math.min(W / (3.2 * U), H * .285 / 166), .5, phone ? .775 : .7)
    gsap.set(world, { ...cam(b.x, b.y, z0, phone ? .52 : .715, line / H), force3D: false }); gsap.set(ground, { strokeWidth: 3.4 })
    dogs.forEach((x, i) => { const p = slot(i), mine = i === bi; gsap.set(x, { x: p.x, y: p.y }); if (!mine) gsap.set($('.dog-in', x), { scale: 0 }); gsap.set($$('.dot, strong', x), mine ? { opacity: 0 } : { opacity: 0 }); })
    gsap.set(iris, { x: W / 2, y: H * .52 })

    // Opening: happens once, on its own clock. The line is drawn, then the dog on it.
    const bd = dogs[bi], h1 = new SplitText($$('.hero h1 > span', s), { type: 'words', mask: 'words', wordsClass: 'l', aria: 'none' }), side = $('.hero-side', s)
    blank(bd); gsap.set($('.hero', s), { opacity: 1 }); gsap.set($$('.dog-in, .cap', s), { opacity: 1 })
    const open = gsap.timeline({ delay: .1 })
    open.from(h1.words, { yPercent: 130, rotation: 5, transformOrigin: '0 100%', duration: 1, stagger: .085, ease: 'power4.out' }, 0).from(ground, { drawSVG: '0%', duration: 1.5, ease: 'power2.inOut' }, .1)/* the children, not the block itself: the scroll film owns the block, so an early scroll cannot strand it */
      .from([...side.children], { opacity: 0, y: 26, duration: .8, stagger: .08, ease: 'power3.out' }, .8)
    draw(open, bd, .55, 1.5)
    const eye = $$('circle', bd)[0]; gsap.set(eye, { transformOrigin: '50% 50%' })
    gsap.timeline({ repeat: -1, repeatDelay: 3.6, delay: 4, scrollTrigger: { trigger: s, start: 'top top', end: '+=600', toggleActions: 'play pause resume pause' } }).to(eye, { scaleY: .08, duration: .07, yoyo: true, repeat: 1 }).to(eye, { scaleY: .08, duration: .07, yoyo: true, repeat: 1 }, '+=.12')

    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } }), others = dogs.filter((_, i) => i !== bi).sort((p, q) => Math.abs(dogs.indexOf(p) - bi) - Math.abs(dogs.indexOf(q) - bi))
    tl.to($('.hero h1', s), { y: -H * .75, duration: .9, ease: 'power2.in' }, .15).to(side, { yPercent: phone ? 0 : -60, y: phone ? 260 : 0, opacity: 0, duration: .5, ease: 'power2.in' }, .12)
      .to(world, { ...wide, duration: 1.7 }, .3).to(ground, { strokeWidth: 6 / Math.sqrt(z1), duration: 1.7 }, .3)
      .to(others.map(x => $('.dog-in', x)), { scale: 1, duration: .5, stagger: .06, ease: 'back.out(1.7)' }, 1.05).to($$('.dot, .dog > strong', s), { opacity: 1, duration: .3, stagger: .012 }, 1.75)
    c.in(tl, 'row', 1.55)
    tl.fromTo($$('.is-wait > .dot', s), { scale: 1 }, { keyframes: [{ scale: 1.7, duration: .16 }, { scale: 1, duration: .22 }], stagger: .05 }, 2.35)
    c.out(tl, 'row', 3.15); c.in(tl, 'sort', 3.45)
    tl.to($$('.dog > strong', s), { opacity: 0, duration: .15 }, 3.6)
    dogs.forEach((x, i) => { const p = slot(i), q = at(i), far = Math.hypot(p.x - q.x, p.y - q.y), t = 3.7 + (+x.dataset.to!) * .07; tl.to(x, { x: q.x, y: q.y, duration: .75 }, t); if (far > 1) tl.to($('.dog-in', x), { keyframes: [{ y: -Math.min(230, 60 + far * .1), rotation: q.x > p.x ? 5 : -5, duration: .375, ease: 'power2.out' }, { y: 0, rotation: 0, duration: .375, ease: 'power2.in' }] }, t) })
    tl.to($$('.dog > strong', s), { opacity: 1, duration: .2 }, 5.2)
    c.out(tl, 'sort', 5.3); tl.to(world, { ...near, duration: 1.1 }, 5.4); c.in(tl, 'why', phone ? 6.1 : 5.6)
    gsap.set($$('.why', s), { opacity: 1 }); tl.fromTo($$('.why > span', s), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .22, stagger: .02, ease: 'power2.out' }, 5.95).to($$('.is-done', s), { opacity: phone ? 0 : .25, duration: .3 }, 5.8)
    c.out(tl, 'why', 7.5)
    tl.to(world, { ...cam(home.x + 8, home.y - 74, 9, .5, .52), duration: 1.15, ease: 'power3.in' }, 7.6).fromTo(iris, { backgroundColor: '#474649' }, { backgroundColor: '#1b2228', duration: .5, ease: 'none' }, 8.3).to(iris, { scale: Math.hypot(W, H) / 20 * 1.12, duration: .55, ease: 'power2.in' }, 8.25).to({}, { duration: 1.75 }, 8.8)
    film('walk', tl, t => { if (scrollY < s.offsetHeight - 80) tone(t > 8.7 ? 'coat' : 'sky'); if (t < 10) filmed(4) })
  }

  /* ── 2. Bruno's stop ── */
  {
    const s = scene('stop'), view = $('.view', s), H = view.clientHeight, c = caps(s), match = $('[data-match]', s), head = $('.k-id', match), panel = $('[data-panel]', s), one = $('[data-card=bruno]', s), two = $('[data-card=tuffy]', s), typed = $('[data-typed=bruno]', s), note = typed.textContent!, fresh = $('[data-new]', s), num = $('[data-count]', s), old = $('[data-echo=old]', s), said = $('[data-echo=new]', s)
    gsap.set($$('.cap', s), { opacity: 1 }); blank(head)
    const pic = $('.p-id .k-id', one).getBoundingClientRect(), from = head.getBoundingClientRect(), v0 = $$('.points path', match), dots = $$('.points circle', match), tags = $$('.pt', match)
    gsap.set(v0, { drawSVG: '0%' }); gsap.set(dots, { scale: 0, transformOrigin: '50% 50%' }); gsap.set(tags, { opacity: 0, y: 14 })
    gsap.fromTo(view, { y: -H }, { y: 0, ease: 'none', scrollTrigger: { trigger: s, start: 'top bottom', end: 'top top', scrub: true } })
    const arrive = gsap.timeline({ scrollTrigger: { trigger: s, start: 'top 100%', end: 'top 34%', scrub: .3 } }); c.in(arrive, 'match', 0); draw(arrive, head, .1, 1)
    const p = { n: 0 }, rowH = fresh.scrollHeight + parseFloat(getComputedStyle(fresh).fontSize) * .9
    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } })
    tl.to(dots, { scale: 1, duration: .2, stagger: .25 }, .1).to(v0, { drawSVG: '100%', duration: .45, stagger: .25 }, .15).to(tags, { opacity: 1, y: 0, duration: .25, stagger: .25 }, .45)
    c.out(tl, 'match', 1.5); tl.to([...tags, ...v0, ...dots], { opacity: 0, duration: .2 }, 1.5)
    tl.fromTo(panel, { y: H * 1.15, rotation: phone ? 4 : 9 }, { y: 0, rotation: 0, duration: 1, ease: 'power3.out' }, 1.6)
      .to(head, { x: pic.left + pic.width * .2 - from.left - from.width / 2, y: pic.top + pic.height * .36 - from.top - from.height / 2, scale: pic.width * .42 / from.width, duration: .95 }, 1.55).to(head, { opacity: 0, duration: .15 }, 2.4).from($('.p-id .k-id', one), { opacity: 0, duration: .2 }, 2.35)
    c.in(tl, 'read', 2.15); tl.fromTo($('[data-prev=bruno]', s), { backgroundColor: 'rgba(143,208,255,0)' }, { backgroundColor: 'rgba(143,208,255,1)', duration: .3 }, 2.6).to($('[data-prev=bruno]', s), { backgroundColor: 'rgba(143,208,255,0)', duration: .3 }, 3.5)
    c.out(tl, 'read', 3.4); c.in(tl, 'write', 3.7)
    tl.fromTo(p, { n: 0 }, { n: note.length, duration: 1.3, ease: 'none', onUpdate: () => { typed.textContent = said.textContent = note.slice(0, Math.round(p.n)) } }, 3.9)
    tl.fromTo(old, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .45, ease: 'power3.out' }, 2.55).to(old, { opacity: 0, y: -30, duration: .3, ease: 'power2.in' }, 3.4).to(said, { opacity: 0, x: W * .3, scale: .3, transformOrigin: '100% 50%', duration: .5, ease: 'power2.in' }, 5.9)
    c.out(tl, 'write', 5.45); c.in(tl, 'next', 5.75)
    const press = $('.press', s), save = $('[data-save]', s)
    tl.fromTo(press, { scale: 1.8, opacity: 0 }, { scale: 1, opacity: .75, duration: .25 }, 5.55).to(save, { scale: .95, duration: .1 }, 5.75).to(save, { scale: 1, duration: .15 }, 5.88).to(press, { scale: 1.7, opacity: 0, duration: .3 }, 5.88)
      .to(one, { height: 0, marginTop: 0, borderTopWidth: 0, opacity: 0, duration: .75 }, 5.95).fromTo(fresh, { height: 0, paddingTop: 0, paddingBottom: 0 }, { height: rowH, duration: .55 }, 6).from($('.dot', fresh), { scale: 0, rotation: -90, duration: .4, ease: 'back.out(2.4)' }, 6.3)
      .to($$('span', save), { yPercent: i => (i ? 0 : -100), y: 0, startAt: { yPercent: i => (i ? 100 : 0), y: 0 }, duration: .4 }, 6.1).from($('.k-id', two), { x: 40, opacity: 0, duration: .4 }, 6.35).to({}, { duration: 1 }, 6.9)
    gsap.set(one, { overflow: 'hidden' })
    film('stop', tl, t => { const n = t > 6.05 ? 6 : 5; num.textContent = String(n); filmed(n) })
  }

  /* ── 3. Two people, one record ── */
  {
    const s = scene('clash'), you = $('[data-slip=you]', s), them = $('[data-slip=them]', s), gate = $('[data-gate]', s), w = (k: string) => new SplitText($(`[data-w=${k}]`, s), { type: 'words', mask: 'words', wordsClass: 'l', aria: 'none' }).words, a = w('a'), b = w('b'), c = w('c'), end = $('[data-w=d]', s), k = phone ? 'scaleX' : 'scaleY'
    gsap.set([b, c], { yPercent: 135 }); gsap.set($$('.stamp', s), { clipPath: 'inset(0 0 100% 0)' }); gsap.set(gate, { [k]: 0 }); gsap.set(end, { opacity: 0 })
    gsap.from(a, { yPercent: 135, stagger: .08, scrollTrigger: { trigger: s, start: 'top 55%', end: 'top 10%', scrub: .5 } })
    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } })
    tl.fromTo(them, { x: W * .3, rotation: 7 }, { x: 0, rotation: 0, duration: 1.1, ease: 'power3.out' }, .1).fromTo(you, { x: -W * .34, rotation: -7 }, { x: phone ? -W * .3 : -W * .16, rotation: -3, duration: 1.3 }, .1)
      .to(b, { yPercent: 0, stagger: .08, duration: .45, ease: 'power3.out' }, .8).to($('[data-stamp=them]', s), { clipPath: 'inset(0 0 0% 0)', duration: .3 }, 1.25).from($('.stamp .tick path', them), { drawSVG: '0%', duration: .3 }, 1.4)
      .to(gate, { [k]: 1, duration: .28, ease: 'power4.in' }, 1.6).to(you, { x: phone ? 14 : 34, rotation: 1.4, duration: .3, ease: 'power3.in' }, 1.66).to(gate, phone ? { y: 7, duration: .06 } : { x: 9, duration: .06 }, 1.95).to(gate, { x: 0, y: 0, duration: .35, ease: 'elastic.out(1.2,.35)' }, 2.01).to(you, { x: 0, rotation: 0, duration: .45, ease: 'back.out(2.2)' }, 1.97)
      .to($('[data-stamp=you]', s), { clipPath: 'inset(0 0 0% 0)', duration: .35 }, 2.3).to(c, { yPercent: 0, stagger: .09, duration: .5, ease: 'power3.out' }, 2.45).to(end, { opacity: 1, duration: .3 }, 2.9).to({}, { duration: .7 }, 3.2)
    film('clash', tl, () => filmed(6))
  }

  /* ── 4. Six days ── */
  {
    const s = scene('six'), H = $('.view', s).clientHeight, c = caps(s), nums = $('[data-nums]', s), num = $('.num', s), days = $$('[data-day]', s), abc = $<SVGPathElement>('[data-t=abc]', s), ipd = $<SVGPathElement>('[data-t=ipd]', s), walker = $('[data-walker]', s), last = $('[data-tdot=ipd]', s)
    const y = H * (phone ? .945 : .89), y2 = H * (phone ? .6 : .66), x0 = phone ? 40 : 90, x6 = W * (phone ? .6 : .56), step = (x6 - x0) / 6, xe = W * (phone ? .82 : .86), bend = `M${x6} ${y} C${x6 + (xe - x6) * .5} ${y} ${x6 + (xe - x6) * .25} ${y2} ${xe - (phone ? 26 : 120)} ${y2} H${W + 40}`
    abc.setAttribute('d', `M-40 ${y} H${x6}`); ipd.setAttribute('d', bend); gsap.set($$('.cap', s), { opacity: 1 }); gsap.set(ipd, { drawSVG: '0%' })
    const dots = Array.from({ length: 7 }, (_, i) => $(`[data-tdot="${i}"]`, s)); dots.forEach((x, i) => gsap.set(x, { x: x0 + step * i, y, backgroundColor: '#f7f9fb', color: 'rgba(0,0,0,0)' })); gsap.set(last, { x: xe, y: y2, scale: 0, backgroundColor: '#f7f9fb' })
    const labels = [$('[data-tl=abc]', s), $('[data-tl=ipd]', s)]; gsap.set(labels[0], { x: x6 - 18, y: y + 22, opacity: 0 }); gsap.set(labels[1], { x: xe - 20, y: y2 + 24, opacity: 0 })
    gsap.set(walker, { x: x0, y }); const split = days.map(x => new SplitText($('span', x), { type: 'lines', mask: 'lines', linesClass: 'l', aria: 'none' }).lines); days.forEach((x, i) => { if (i) { gsap.set(split[i], { yPercent: 135 }); gsap.set($('strong', x), { opacity: 0 }) } })
    gsap.from(abc, { drawSVG: '0%', scrollTrigger: { trigger: s, start: 'top 60%', end: 'top top', scrub: .5 } })
    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' } }), walk = (dur: number, at: number) => tl.to($('svg', walker), { keyframes: [{ rotation: -2.5, y: -7, duration: dur / 4 }, { rotation: 1.5, y: 0, duration: dur / 4 }, { rotation: -2, y: -6, duration: dur / 4 }, { rotation: 0, y: 0, duration: dur / 4 }], transformOrigin: '50% 95%' }, at)
    for (let i = 0; i <= 6; i++) {
      const at = i * .72; if (i) { tl.to(nums, { yPercent: -100 / 7 * i, duration: .42, ease: 'power3.inOut' }, at).to(walker, { x: x0 + step * i, duration: .45 }, at); walk(.45, at); tl.to(split[i - 1], { yPercent: -135, duration: .26, stagger: .03, ease: 'power2.in' }, at - .06).to($('strong', days[i - 1]), { opacity: 0, duration: .15 }, at - .06) }
      if (i && i < 6) tl.to(split[i], { yPercent: 0, duration: .34, stagger: .04, ease: 'power3.out' }, at + .16).to($('strong', days[i]), { opacity: 1, duration: .15 }, at + .2)
      tl.to(dots[i], { backgroundColor: i < 6 ? '#0f2536' : '#ffb800', color: i < 6 ? '#fff' : 'rgba(0,0,0,0)', duration: .12 }, at + (i ? .4 : .3)).to(dots[i], { keyframes: [{ scale: 1.35, duration: .1 }, { scale: 1, duration: .16 }] }, at + (i ? .38 : .28))
    }
    tl.to(num, { color: '#ffb800', duration: .06, ease: 'none' }, 4.66); if (phone) tl.to(num, { y: -H * .6, duration: .4, ease: 'power2.in' }, 4.95)
    c.in(tl, 'six', phone ? 5.2 : 4.75); c.out(tl, 'six', 6.5); c.in(tl, 'one', 6.8)
    tl.to(dots[6], { backgroundColor: '#0f2536', color: '#fff', duration: .15 }, 6.6).to(labels[0], { opacity: 1, duration: .2 }, 6.6).to(ipd, { drawSVG: '100%', duration: 1, ease: 'power1.inOut' }, 6.7).to(walker, { motionPath: { path: ipd, align: ipd, end: Math.min(.97, .9 * (xe - x6 + 40) / (W + 40 - x6)) }, duration: 1.05 }, 6.8)
    walk(.52, 6.8); walk(.52, 7.32); tl.to(last, { scale: 1, duration: .3, ease: 'back.out(2.5)' }, 7.65).to(labels[1], { opacity: 1, duration: .2 }, 7.75).to({}, { duration: .8 }, 8)
    film('six', tl, () => filmed(7))
  }

  /* ── 5 to 8. Pages that scroll freely ── */
  const rise = (el: Element, o: ScrollTrigger.Vars = {}) => { if (/^H\d$/.test(el.tagName)) { const x = new SplitText(el, { type: 'lines', mask: 'lines', linesClass: 'l', aria: 'none' }); gsap.from(x.lines, { yPercent: 135, rotation: 2, transformOrigin: '0 100%', duration: 1, stagger: .1, ease: 'power4.out', scrollTrigger: { trigger: el, start: 'top 84%', toggleActions: 'play none none reverse', ...o } }) } else gsap.from(el, { opacity: 0, y: 36, duration: .8, delay: .12, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse', ...o } }) }
  rise($('.ask-head h2', root)); rise($('.ask-head p', root)); $$('[data-rise]', root).forEach(x => rise(x))
  gsap.from($$('.field li', root), { scale: 0, rotation: () => gsap.utils.random(-12, 12), transformOrigin: '50% 60%', duration: .6, stagger: .045, ease: 'back.out(1.6)', clearProps: 'transform', scrollTrigger: { trigger: $('.field', root), start: 'top 82%', toggleActions: 'play none none none' } })
  gsap.from($('[data-fill]', root), { scaleY: 0, ease: 'none', scrollTrigger: { trigger: $('.names', root), start: 'top 60%', end: 'bottom 60%', scrub: .3 } })
  for (const n of $$('[data-name]', root)) gsap.timeline({ scrollTrigger: { trigger: n, start: 'center 62%', toggleActions: 'play none none reverse' } }).fromTo($('strong', n), { x: phone ? 14 : 46, color: '#6f8b9f' }, { x: 0, color: '#fff', duration: .55, ease: 'power3.out' }, 0).fromTo($('.dot', n), { scale: .4 }, { scale: 1, duration: .45, ease: 'back.out(3)' }, 0).from($('.tick path', n), { drawSVG: '0%', duration: .3 }, .1).fromTo($(':scope > span:last-child', n), { opacity: 0, x: 20 }, { opacity: 1, x: 0, duration: .45, ease: 'power2.out' }, .12)
  small(root)
  for (const f of $$('[data-fact]', root)) { const lines = $$<SVGPathElement>('path:not(.d-fade)', f), t = gsap.timeline({ scrollTrigger: { trigger: f, start: 'top 82%', toggleActions: 'play none none reverse' } }); t.from(lines, { drawSVG: '0%', duration: .75, stagger: .2, ease: 'power2.inOut' }).from($$('.d-dot', f), { scale: 0, transformOrigin: '50% 50%', duration: .4, stagger: .12, ease: 'back.out(3)' }, '-=.35'); if ($('.d-fade', f)) t.from($('.d-fade', f), { opacity: 0, x: -14, duration: .5 }, '-=.2'); f.addEventListener('pointerenter', () => { if (!t.isActive() && t.progress() === 1) t.restart() }) }
  gsap.fromTo($('[data-tablet]', root), { y: 130, scale: .9, transformOrigin: '0 100%' }, { y: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: $('.devices', root), start: 'top bottom', end: 'top 25%', scrub: .5 } })
  gsap.fromTo($('[data-hand]', root), { y: phone ? 60 : 320 }, { y: 0, ease: 'none', scrollTrigger: { trigger: $('.devices', root), start: 'top 95%', end: phone ? 'top 50%' : 'top 5%', scrub: .5 } })
  const sit = $('[data-sit]', root), last = gsap.timeline({ scrollTrigger: { trigger: scene('rev'), start: 'top 96%', toggleActions: 'play none none reverse' } }); blank(sit); draw(last, sit, 0, 1.2)
  const rev = new SplitText($('[data-rev]', root), { type: 'chars', charsClass: 'ch', aria: 'none' }); gsap.from(rev.chars, { yPercent: 105, stagger: .06, ease: 'power3.out', scrollTrigger: { trigger: $('[data-rev]', root), start: 'top 98%', end: 'bottom 88%', scrub: .5 } })
}

/** Small answers to a pointer: faces turn towards it, and main buttons lean a little. Touch screens skip these. */
function small(root: HTMLElement) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
  const field = $('.field', root)
  const faces = $$('li', field).map(li => { const svg = $('.k-id', li); return { li, svg, r: gsap.quickTo(svg, 'rotation', { duration: .5, ease: 'power3' }), x: gsap.quickTo(svg, 'x', { duration: .5, ease: 'power3' }) } })
  const look = (e: PointerEvent) => { for (const f of faces) { const b = f.li.getBoundingClientRect(), dx = (e.clientX - b.left - b.width / 2) / innerWidth, near = Math.max(-1, Math.min(1, dx * 2.4)); f.r(near * 9); f.x(near * 6) } }, rest = () => { for (const f of faces) { f.r(0); f.x(0) } }
  field.addEventListener('pointermove', look); field.addEventListener('pointerleave', rest)
  const undo: (() => void)[] = [() => { field.removeEventListener('pointermove', look); field.removeEventListener('pointerleave', rest) }]
  for (const b of $$('.go', root)) { const x = gsap.quickTo(b, 'x', { duration: .35, ease: 'power3' }), y = gsap.quickTo(b, 'y', { duration: .35, ease: 'power3' }), m = (e: PointerEvent) => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * .08); y((e.clientY - r.top - r.height / 2) * .16) }, o = () => { x(0); y(0) }; b.addEventListener('pointermove', m); b.addEventListener('pointerleave', o); undo.push(() => { b.removeEventListener('pointermove', m); b.removeEventListener('pointerleave', o) }) }
  gsap.context(() => () => undo.forEach(f => f()))
}
