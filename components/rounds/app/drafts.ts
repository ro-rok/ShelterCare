import { useEffect, useState, useSyncExternalStore } from 'react'
import { ApiError, fmtTime, isOpen, needsToday, todayEntry, type Api, type Case } from '../model'
import { useApp, useWrite } from '../kit'

/* Unsaved text lives outside every screen, so changing stop, opening a record or losing a session never discards it.
   `base` is the record as it stood when typing began. Saving sends that version, so a colleague's change is always caught. */
interface Draft { text: string; base: Case; seen: string }
const all = new Map<string, Draft>(), listeners = new Set<() => void>()
let version = 0, owner: string | null = null
const tell = () => { version++; listeners.forEach(l => l()) }
const put = (id: string, d: Draft | null) => { if (d) all.set(id, d); else all.delete(id); tell() }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/* One answer to "is today written?", used by the marker, the header, the route and every count.
   `fresh` holds a confirmed save until the next read catches up. `pending` holds the old answer while a save is on its way.
   `unsure` is a save whose outcome is unknown. It counts as not written until someone checks, even if you leave the stop. */
const fresh = new Map<string, Case>(), pending = new Map<string, EntryMark>(), unsure = new Map<string, ApiError>()
export type EntryMark = 'done' | 'wait' | 'unsure'
export const latest = (c: Case): Case => { const f = fresh.get(c.id); return f && f.version > c.version ? f : c }
export const entryMark = (c: Case): EntryMark => pending.get(c.id) ?? (unsure.has(c.id) ? 'unsure' : needsToday(c) ? 'wait' : 'done')
export const waits = (c: Case) => entryMark(c) !== 'done'
/** Redraws on any change here, and lets go of held saves once a read includes them. */
export function useEntryMarks(read: Case[] = []) { useSyncExternalStore(subscribe, () => version); useEffect(() => { for (const c of read) if ((fresh.get(c.id)?.version ?? Infinity) <= c.version) fresh.delete(c.id) }, [read]) }

const stored = (c: Case) => todayEntry(c)?.text ?? ''
const changed = (d?: Draft) => !!d && d.text.trim() !== stored(d.base).trim()
const unsaved = (d?: Draft) => changed(d) && !!d!.text.trim()

export const forgetAll = () => { for (const m of [all, fresh, pending, unsure]) m.clear(); tell() }
/** Drafts belong to the person who typed them. */
export function useDraftOwner(id: string | null) {
  useEffect(() => { if (id && id !== owner) { if (owner) forgetAll(); owner = id } }, [id])
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if ([...all.values()].some(unsaved)) e.preventDefault() }; addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn) }, [])
}
export function useHasDraft() { useSyncExternalStore(subscribe, () => version); return (id: string) => unsaved(all.get(id)) }

/** After this person's own change to the same version, their draft moves to the new version. Anyone else's change still stops the save. */
export async function followOwnChange(api: Api, before: Case) {
  const d = all.get(before.id); if (!d || d.base.version !== before.version) return
  try { const { record } = await api.getCase(before.id); if (record.version === before.version + 1) put(before.id, { ...d, base: record }) } catch { /* the next save will ask */ }
}

export function useEntry(read: Case, reload: () => void) {
  const { api } = useApp(), w = useWrite(), [savedAt, setSavedAt] = useState('')
  useSyncExternalStore(subscribe, () => version)
  const record = latest(read), id = record.id, d = all.get(id), base = d?.base ?? record, text = d?.text ?? stored(record), before = todayEntry(base), lost = unsure.get(id), mark = entryMark(record)
  useEffect(() => { const x = all.get(id); if (x && x.text === stored(x.base) && record.version >= x.base.version) put(id, null); if ((fresh.get(id)?.version ?? Infinity) <= read.version) fresh.delete(id) }, [id, record.version, read.version, d])
  return {
    record, mark, text, base, open: isOpen(record), existing: todayEntry(record), dirty: changed(d), ready: unsaved(d) && !lost, unsure: !!lost,
    write: lost && w.state !== 'error' && w.state !== 'saving' ? { ...w, state: 'error' as const, error: lost } : w,
    savedAt: !changed(d) && !lost && w.state !== 'error' && w.state !== 'saving' ? savedAt : '',
    /** Someone else wrote today's entry after typing began. Saving would replace it. */
    crossed: d && changed(d) && before && before.text !== d.seen ? before : null,
    setText: (t: string) => { put(id, { text: t, base, seen: d?.seen ?? stored(record) }); if (w.state === 'saved' || (w.state === 'error' && w.error?.code !== 'VERSION_CONFLICT')) w.reset() },
    save: async () => {
      if (w.state === 'saving' || w.wait > 0 || lost) return
      pending.set(id, mark); tell()
      const r = await w.run(async a => {
        try { const x = await a.recordTreatment(id, base.version, text); fresh.set(id, x); all.set(id, { text: stored(x), base: x, seen: stored(x) }); return x }
        catch (e) { if (e instanceof ApiError && e.code === 'NO_RESPONSE') unsure.set(id, e); throw e }
        finally { pending.delete(id); tell() }
      })
      if (r) { setSavedAt(fmtTime(todayEntry(r.value)?.enteredAt ?? r.value.updatedAt)); reload() }
      return r?.value
    },
    /** Reads the record again and carries the text over to the version just read. */
    check: async () => {
      try {
        const { record: now } = await api.getCase(id), x = all.get(id), t = todayEntry(now)
        fresh.set(id, now); unsure.delete(id); if (x) all.set(id, { ...x, base: now }); tell()
        if (t && x && t.text === x.text.trim()) setSavedAt(fmtTime(t.enteredAt ?? now.updatedAt))
        w.reset(); reload()
      } catch { await w.run(a => a.getCase(id)) }
    },
  }
}
export type EntryState = ReturnType<typeof useEntry>
