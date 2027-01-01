import type { z } from 'zod'
import Dog from '@/models/Dog'
import type { listQuerySchema } from '../api/validation'
import { addDays, dayToDate, diffDays, shelterDay, today, validShelterDay } from '../domain/calendar'
import { publicCase, type CaseData } from './caseState'

const literal = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
const NOT_ARCHIVED = { archivedAt: null }
const NOT_TRANSFERRED = { $ne: 'moved-to-ipd' }

export async function listCases(params: z.output<typeof listQuerySchema>) {
  const { page, limit, status, caseType } = params
  const query: CaseData = { ...NOT_ARCHIVED }
  if (params.condition) query.generalCondition = { $in: [params.condition] }
  if (params.severity) query.severity = params.severity
  if (status === 'moved-to-ipd') {
    query.transferStatus = 'moved-to-ipd'
  } else {
    if (status) query.status = status
    if (caseType === 'abc' && (!status || status === 'active')) query.transferStatus = NOT_TRANSFERRED
  }
  if (params.reporter) query['reporter.name'] = literal(params.reporter)
  if (params.vaccination) query['vaccination.known'] = params.vaccination === 'known'
  if (caseType) query.caseType = caseType
  if (params.admissionFrom || params.admissionTo) {
    query.admissionDate = {
      ...(params.admissionFrom ? { $gte: params.admissionFrom } : {}),
      ...(params.admissionTo ? { $lt: dayToDate(addDays(shelterDay(params.admissionTo), 1)) } : {}),
    }
  }
  if (params.q) query.$or = [{ name: literal(params.q) }, { pickupLocality: literal(params.q) }]

  const [items, total] = await Promise.all([
    Dog.find(query).sort({ ...params.sort, _id: 1 }).skip((page - 1) * limit).limit(limit).lean<CaseData[]>(),
    Dog.countDocuments(query),
  ])
  return { items: items.map(publicCase), total, page, pages: Math.ceil(total / limit) }
}

export async function caseStats(caseType?: 'abc' | 'ipd-opd') {
  const count = (filter: CaseData) => Dog.countDocuments({ ...NOT_ARCHIVED, ...filter })
  // Operational "active" matches the write paths: pre-migration records without a status
  // are open cases, so they are counted rather than silently dropped from the dashboard.
  const active = { status: { $in: ['active', null] }, transferStatus: NOT_TRANSFERRED }
  const [ipdOpdActive, abcActive, severe, recovered, abcSuccess] = await Promise.all([
    caseType === 'abc' ? 0 : count({ ...active, $or: [{ caseType: 'ipd-opd' }, { caseType: { $exists: false } }] }),
    caseType === 'ipd-opd' ? 0 : count({ ...active, caseType: 'abc' }),
    count({ ...active, severity: 'High' }),
    count({ status: 'released' }),
    count({ status: 'released', caseType: 'abc' }),
  ])
  const totalActive = ipdOpdActive + abcActive
  return { ipdOpdActive, abcActive, totalActive, total: totalActive, severe, recovered, abcSuccess }
}

/**
 * Open cases without a treatment entry for today, with the number of uncovered days
 * since admission. The full date list is never needed by clients and is not built:
 * counting arithmetically keeps this endpoint cheap enough for its polling cadence.
 */
export async function pendingTreatments() {
  const day = today()
  const filter: CaseData = { ...NOT_ARCHIVED, status: { $in: ['active', null] }, transferStatus: NOT_TRANSFERRED, admissionDate: { $ne: null } }
  const cases = await Dog.find(
    filter,
    { name: 1, tokenNumber: 1, caseType: 1, admissionDate: 1, 'treatments.date': 1, 'treatments.origin': 1 },
  ).lean<CaseData[]>()

  const dogs = cases.flatMap(doc => {
    const admissionDay = shelterDay(doc.admissionDate)
    if (admissionDay > day) return []
    // One pass over the recorded entries: distinct covered days inside the episode.
    // Entries never repeat a day in current writes, but legacy data can, so count distinct.
    const coveredDays = new Set<string>()
    let coveredToday = false
    for (const entry of doc.treatments ?? []) {
      const entryDay = validShelterDay(entry.date)
      if (!entryDay) continue
      if (entryDay === day) coveredToday = true
      if (entryDay >= admissionDay && entryDay <= day) coveredDays.add(entryDay)
    }
    if (coveredToday) return []
    return [{
      _id: doc._id,
      name: doc.name,
      tokenNumber: doc.tokenNumber,
      caseType: doc.caseType,
      admissionDate: doc.admissionDate,
      missingCount: diffDays(admissionDay, day) + 1 - coveredDays.size,
    }]
  })
  return { count: dogs.length, dogs }
}
