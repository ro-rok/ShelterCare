import { useId } from 'react'
import type { Case } from '../../../components/rounds/model/types'
import { cx } from '../../../components/rounds/kit/ui'

/**
 * Identification drawing, in the manner of the markings chart in a veterinary passport.
 * It records coat, patch, ears and mark so staff can match an animal to its record. It is not decoration.
 * view="head" for rows and headers down to 24px; view="body" for the record itself.
 */
export function IdDrawing({ c, view = 'head', className, title }: { c: Pick<Case, 'look' | 'name'>; view?: 'head' | 'body'; className?: string; title?: string }) {
  const id = useId().replace(/\W/g, ''), { coat, patch, ears, mark } = c.look ?? { coat: '#b98a5a', patch: '#f3ead9', ears: 'half' as const, mark: 'none' as const }
  const ink = 'var(--id-ink, #22282b)', tone = (x: string) => `color-mix(in oklab, ${x} var(--id-strength, 74%), var(--id-ground, #fff))`
  const C = tone(coat), P = tone(patch), S = { stroke: ink, strokeWidth: view === 'head' ? 1.6 : 1.3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  const lum = parseInt(coat.slice(1, 3), 16) * .3 + parseInt(coat.slice(3, 5), 16) * .59 + parseInt(coat.slice(5, 7), 16) * .11, detail = lum < 70 ? '#e8e4dc' : ink
  const a = { role: title ? 'img' : undefined, 'aria-hidden': title ? undefined : true, 'aria-label': title } as const
  if (view === 'head') {
    const upL = 'M22.5 37 C17 25 16.5 13 20 5.5 C28 9.5 34.5 17 38 25.5 Z', flopL = 'M31 23.5 C20 21.5 11 27 9 39 C7.8 48 11.5 56 16.5 56.5 C22.5 54.5 23.5 43 28.5 35.5 Z', m = 'matrix(-1 0 0 1 100 0)'
    const skull = 'M50 21.5 C63.5 21.5 73.5 29 75.5 41 C77 50 73.5 57 68.5 62.5 C65.5 66 64.8 71.5 63.8 77 C62.3 85.5 57 90.5 50 90.5 C43 90.5 37.7 85.5 36.2 77 C35.2 71.5 34.5 66 31.5 62.5 C26.5 57 23 50 24.5 41 C26.5 29 36.5 21.5 50 21.5 Z'
    return <svg viewBox="0 0 100 100" className={cx('k-id', className)} {...a}>
      <defs><clipPath id={id}><path d={skull} /></clipPath></defs>
      {(ears === 'up' || ears === 'half') && <path d={upL} fill={C} {...S} />}{ears === 'up' && <path d={upL} transform={m} fill={C} {...S} />}
      <path d={skull} fill={C} />
      <g clipPath={`url(#${id})`}>
        {mark === 'blaze' && <path d="M47.5 18 C47 38 45 50 40 62 C35 72 35 92 50 92 C65 92 65 72 60 62 C55 50 53 38 52.5 18 Z" fill={P} />}
        {mark === 'mask' && <path d="M22 45 C31 38 42 41 50 49 C58 41 69 38 78 45 L70 66 L64 92 H36 L30 66 Z" fill={P} />}
        {mark === 'eye' && <path d="M55 38 C60 28 75 30 78 42 C79 54 70 60 63 57 C55 54 52 46 55 38 Z" fill={P} />}
        {(mark === 'eye' || mark === 'none') && <path d="M50 66 C59 66 65 71 65 80 L60 94 H40 L35 80 C35 71 41 66 50 66 Z" fill={tone(patch)} opacity=".55" />}
      </g>
      <path d={skull} fill="none" {...S} />
      {ears === 'flop' && <path d={flopL} fill={`color-mix(in oklab, ${C} 88%, #000)`} {...S} />}{ears !== 'up' && <path d={flopL} transform={m} fill={`color-mix(in oklab, ${C} 88%, #000)`} {...S} />}
      {[39, 61].map(x => { const dark = (mark === 'mask' && parseInt(patch.slice(1, 3), 16) < 90) || (mark === 'eye' && x === 61 && parseInt(patch.slice(1, 3), 16) < 90); const over = mark === 'mask' || (mark === 'eye' && x === 61); return <ellipse key={x} cx={x} cy="49.5" rx="2.9" ry="2.5" fill={dark ? '#e8e4dc' : over ? ink : detail} /> })}
      <path d="M43.8 73.2 C44.5 70.6 55.5 70.6 56.2 73.2 C56 76.8 52.5 79 50 79 C47.5 79 44 76.8 43.8 73.2 Z" fill={ink} /><path d="M50 79 V82.8 M43.5 84 C46.5 86.2 49.2 85.4 50 82.8 C50.8 85.4 53.5 86.2 56.5 84" fill="none" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  }
  const body = 'M30 47 C33 41 41 37.5 49 38.5 C56 39.5 60 44 66 49 C75 53.5 92 54 108 53 C122 52 134 52.5 142 57 C149 53 155 44 157 33 C158 28.5 163 29 163 33.5 C163 47 157 60 149.5 67 C152 76 150.5 83 153 90 C156 97 158 101 156.5 107 L155.5 127 C155.4 129.5 158 131 158 133 H146.5 C145 124 146.5 115 145.5 108 C140 104 135 98 132.5 92 C120 96 104 97 92 94 C91 104 90 116 90 127 C90 129.5 92 131 92 133 H81 C80.5 121 79.5 108 77 96 C70 91 64 82 60.5 72 C56 73.5 51 72 47 68.5 C41 69 33 68 27 65 C22.5 63 21 59 22.5 56 C24.5 53 28 51.5 30 47 Z'
  return <svg viewBox="8 14 164 124" className={cx('k-id', className)} {...a}>
    <defs><clipPath id={id}><path d={body} /></clipPath></defs>
    <path d="M134 90 C133 101 131 113 131 126 C131 129 133 131 133 133 H121.5 C120 120 121 106 119 92 Z M99 92 C101 104 101 116 102 126 C102.3 129 104 131 104 133 H93.5 C92.5 121 90 106 87 92 Z" fill={`color-mix(in oklab, ${C} 90%, #000)`} {...S} />
    <path d={body} fill={C} />
    <g clipPath={`url(#${id})`}>
      {mark === 'blaze' && <path d="M20 66 C30 60 33 50 37 38 L42 38 C41 50 40 60 47 70 Z M58 66 C62 80 72 92 80 100 L92 96 C78 88 72 78 70 64 Z" fill={P} />}
      {mark === 'mask' && <path d="M18 70 V50 C28 44 40 46 46 52 C49 58 49 66 46 72 Z M96 50 C104 62 124 62 138 50 Z" fill={P} />}
      {mark === 'eye' && <path d="M35 44 C40 40 49 42 49 49 C48 55 39 56 36 52 Z M104 50 C98 62 104 78 118 76 C130 74 132 60 126 48 Z" fill={P} />}
      {mark === 'none' && <path d="M70 82 C86 90 112 92 132 84 L134 100 H74 Z" fill={P} opacity=".7" />}
      <path d="M76 124 H94 V136 H76 Z M143 124 H160 V136 H143 Z" fill={P} />
    </g>
    <path d={body} fill="none" {...S} />
    {ears === 'flop' ? <path d="M47 40.5 C54 41 59 47 59 55 C59 61 56 66 53 65.5 C49 63.5 47 55 44 49 Z" fill={`color-mix(in oklab, ${C} 86%, #000)`} {...S} /> : <path d={ears === 'up' ? 'M43 40 C43 31 47 23 52 19 C56 25 58 34 57 44 Z' : 'M43 40 C43 33 46 27 50 24 C56 26 61 32 62 40 C59 41 56 42 55 45 Z'} fill={`color-mix(in oklab, ${C} 92%, #000)`} {...S} />}
    <circle cx="37.5" cy="50.5" r="1.7" fill={mark === 'mask' && parseInt(patch.slice(1, 3), 16) < 90 ? '#e8e4dc' : mark === 'eye' ? ink : detail} /><path d="M22 56 C23.5 53.8 27 53.4 28.2 55 C28 57.6 24.6 59.3 22.2 58.4 Z" fill={ink} /><path d="M25 62 C31 63.6 36 63 40 60.5" fill="none" stroke={detail} strokeWidth="1.2" strokeLinecap="round" />
  </svg>
}
