import { bloodTestDue, dayNumber, dayOf, fmtDay, fmtTime, fmtWeekday, isDaySix, isOpen, missingDays, needsToday, todayEntry, today, addDays, lastReport, ageText, genderText, type Case, type Staff } from '../model'

import { entryMark, waits } from './drafts'

/* The order of a round. It sorts recorded facts. It is not a clinical score. */
export type Order = 'attention' | 'kennel' | 'admission'
export const ORDERS: { value: Order; label: string; rule: string }[] = [
  { value: 'attention', label: 'Attention first', rule: 'Day 6, then blood test due, high severity, missed days, longest stay.' },
  { value: 'kennel', label: 'By kennel', rule: 'Kennel text as recorded, then needs attention.' },
  { value: 'admission', label: 'By admission', rule: 'Longest stay first.' },
]
export type ReasonKind = 'day-six' | 'blood' | 'high' | 'missed' | 'entry'
export interface Reason { kind: ReasonKind; label: string; short: string; detail: string; brief?: string }
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** Why an animal is on the round, in the order that places it. */
export function reasons(c: Case): Reason[] {
  if (!isOpen(c)) return []
  const out: Reason[] = [], gaps = missingDays(c)
  if (isDaySix(c)) out.push({ kind: 'day-six', label: 'Day 6 since ABC admission', short: 'Day 6', detail: 'A doctor can assess whether to move to IPD.', brief: 'a doctor can assess for IPD' })
  if (bloodTestDue(c)) out.push({ kind: 'blood', label: 'Blood test due', short: 'Blood test due', detail: lastReport(c) ? `Last report ${fmtDay(lastReport(c))}.` : 'Marked as required. No report yet.', brief: lastReport(c) ? `last report ${fmtDay(lastReport(c))}` : 'no report yet' })
  if (c.severity === 'High') out.push({ kind: 'high', label: 'High severity', short: 'High severity', detail: c.generalCondition.join(', ') || 'Set by a doctor.', brief: c.generalCondition.join(', ') || 'set by a doctor' })
  if (gaps.length) out.push({ kind: 'missed', label: plural(gaps.length, 'missed day'), short: plural(gaps.length, 'missed day'), detail: gaps.slice(-3).map(d => `${fmtWeekday(d)} ${fmtDay(d)}`).join(', ') + (gaps.length > 3 ? ` and ${gaps.length - 3} earlier` : '') + ' has no entry.', brief: gaps.slice(-3).map(d => `${fmtWeekday(d)} ${fmtDay(d)}`).join(', ') + (gaps.length > 3 ? ` and ${gaps.length - 3} earlier` : '') })
  if (gaps.length > 1) out.at(-1)!.detail = out.at(-1)!.detail.replace('has no', 'have no')
  if (entryMark(c) === 'unsure') out.push({ kind: 'entry', label: 'Entry not confirmed', short: 'Entry not confirmed', detail: 'Check the record before writing again.' })
  else if (needsToday(c)) out.push({ kind: 'entry', label: 'No entry today', short: "Today's entry", detail: dayNumber(c) === 0 ? 'Admitted today.' : gaps.length || !c.admissionDate ? '' : 'Every earlier day has an entry.' })
  return out
}
const WEIGHT: Record<ReasonKind, number> = { 'day-six': 8, blood: 4, high: 2, missed: 1, entry: 0 }
const weight = (c: Case) => reasons(c).reduce((n, r) => n + WEIGHT[r.kind], 0)
const byStay = (a: Case, b: Case) => a.admissionDate.localeCompare(b.admissionDate) || a.id.localeCompare(b.id)
const byNeed = (a: Case, b: Case) => weight(b) - weight(a) || byStay(a, b)

export function arrange(cases: Case[], order: Order): string[] {
  if (order === 'kennel') return [...cases].sort((a, b) => Number(!a.kennelCluster) - Number(!b.kennelCluster) || (a.kennelCluster ?? '').localeCompare(b.kennelCluster ?? '') || byNeed(a, b)).map(c => c.id)
  if (order === 'admission') return [...cases].sort(byStay).map(c => c.id)
  const done = cases.filter(c => !waits(c)).sort((a, b) => (todayEntry(a)!.enteredAt ?? '').localeCompare(todayEntry(b)!.enteredAt ?? ''))
  return [...done, ...cases.filter(waits).sort(byNeed)].map(c => c.id)
}
/** Stops never move while someone is working. New animals join at the end. */
let kept: { who: string; order: Order; day: string; ids: string[] } | null = null
export function sequence(cases: Case[], order: Order, who: string): Case[] {
  const by = new Map(cases.map(c => [c.id, c]))
  if (!kept || kept.who !== who || kept.order !== order || kept.day !== today()) kept = { who, order, day: today(), ids: arrange(cases, order) }
  else { const ids = kept.ids.filter(i => by.has(i)), fresh = cases.filter(c => !ids.includes(c.id)); kept = { ...kept, ids: [...ids, ...fresh.sort(byNeed).map(c => c.id)] } }
  return kept.ids.map(i => by.get(i)!)
}
export const forgetRoute = () => { kept = null }
export const nextWaiting = (route: Case[], from: string) => { const i = route.findIndex(c => c.id === from), turn = [...route.slice(i + 1), ...route.slice(0, Math.max(0, i))]; return turn.find(waits) }

/* What other people did since this person's last working day, from the records themselves. */
export interface News { id: string; at: string; c: Case; who: string; what: string; text?: string }
export function newsSince(cases: Case[], me: Staff): { since: string; items: News[] } {
  const mine = cases.flatMap(c => c.treatments).filter(t => t.enteredById === me.id && t.date && t.date < today()).map(t => t.date!).sort()
  const since = mine.at(-1) ?? addDays(today(), -1), items: News[] = []
  for (const c of cases) {
    for (const t of c.treatments) {
      if (t.origin) continue
      if (t.lateEntry && t.correctedAt && t.correctedById !== me.id && dayAfter(t.correctedAt, since)) items.push({ id: t.key + 'l', at: t.correctedAt, c, who: t.correctedBy!, what: `added a late entry for ${fmtDay(t.date)}`, text: t.text })
      else if (t.correctedAt && t.correctedById !== me.id && dayAfter(t.correctedAt, since)) items.push({ id: t.key + 'c', at: t.correctedAt, c, who: t.correctedBy!, what: `corrected the entry for ${fmtDay(t.date)}`, text: t.text })
      else if (t.enteredAt && t.enteredById !== me.id && dayAfter(t.enteredAt, since)) items.push({ id: c.id + t.key, at: t.enteredAt, c, who: t.enteredBy, what: 'wrote', text: t.text })
    }
    // The record keeps who admitted by account and role, so the line names the role.
    if (c.admittedBy && c.admittedBy.userId !== me.id && c.createdAt && dayAfter(c.createdAt, since)) items.push({ id: c.id + 'a', at: c.createdAt, c, who: c.admittedBy.name ?? (c.admittedBy.role === 'doctor' ? 'A doctor' : 'A paravet'), what: 'admitted' })
  }
  return { since, items: items.sort((a, b) => b.at.localeCompare(a.at)) }
}
const dayAfter = (iso: string, day: string) => dayOf(iso) >= day
export const dayWord = (day: string) => (day === today() ? 'Today' : day === addDays(today(), -1) ? 'Yesterday' : `${fmtWeekday(day)} ${fmtDay(day)}`)
export const dayStamp = (day: string) => `${fmtWeekday(day)} ${fmtDay(day)}`
export const person = (c: Case) => [genderText(c.gender), ageText(c)].filter(Boolean).join(', ') || 'Sex and age not recorded'
/** " by Dr Ira", " by a doctor", or nothing when the record does not say. */
export const admittedBy = (c: Case) => (c.admittedBy ? ` by ${c.admittedBy.name ?? (c.admittedBy.role === 'doctor' ? 'a doctor' : 'a paravet')}` : '')
export const place = (c: Case) => c.kennelCluster ? `Kennel ${c.kennelCluster}` : 'No kennel recorded'
export const kind = (c: Case) => `${c.caseType === 'abc' ? 'ABC' : 'IPD/OPD'}${dayNumber(c) == null ? '' : `, day ${dayNumber(c)}`}`
export const wroteAt = (c: Case) => { const t = todayEntry(c); return t?.enteredAt ? fmtTime(t.enteredAt) : '' }
/** "Blood test due, high severity, 1 missed day" */
export const reasonLine = (rs: Reason[]) => rs.map((r, i) => (i ? r.short[0].toLowerCase() + r.short.slice(1) : r.short).replaceAll(' ', '\u00a0')).join(', ')
