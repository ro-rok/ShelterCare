/* How the working app shows an animal: its latest photo through authorised access, or its initial. */
import { useState } from 'react'
import type { Api } from '../model/api'
import type { Case } from '../model/types'
import { cx } from '../kit/ui'
import type { Picture } from '../kit/app'
import './photo.css'

function Photo({ api, c, view, title }: { api: Api; c: Case; view: 'head' | 'body'; title?: string }) {
  const value = c.media.findLast(m => m.field === 'photos')?.value, url = value ? api.contentUrl(value) : '', [failed, setFailed] = useState('')
  if (url && failed !== url) return <img className={cx('k-id k-photo', view === 'body' && 'is-body')} src={url} alt={title ?? ''} loading="lazy" decoding="async" onError={() => setFailed(url)} />
  return <span className={cx('k-id k-initial', view === 'body' && 'is-body')} role={title ? 'img' : undefined} aria-label={title ? `${title}. No photo to show.` : undefined} aria-hidden={title ? undefined : true}>{c.name.slice(0, 1).toUpperCase()}</span>
}
export const photoPicture = (api: Api): Picture => function picture(c, view, title) { return <Photo key={c.id} api={api} c={c} view={view} title={title} /> }
