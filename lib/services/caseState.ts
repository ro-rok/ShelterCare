// Lifecycle of one episode record.
//
//   admit ─▶ active ABC ──transfer──▶ transferred (historical)  + new active IPD/OPD
//            active ABC ──release / deceased──▶ closed
//   admit ─▶ active IPD/OPD ──release / deceased──▶ closed
//
// Archival is a separate administrative flag. Closed, transferred and archived records
// change only through audited corrections (archived ones not at all).
import { Types, type ClientSession } from 'mongoose'
import Dog from '@/models/Dog'
import { conflict, notFound } from '../api/errors'

// Lean documents: legacy records may lack any field, so the shape is deliberately loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CaseData = Record<string, any>

export type CaseState = 'active-abc' | 'active-ipd-opd' | 'transferred' | 'released' | 'deceased' | 'archived'

export function caseState(doc: CaseData): CaseState {
  if (doc.archivedAt) return 'archived'
  if (doc.status === 'released') return 'released'
  if (doc.status === 'deceased') return 'deceased'
  if (doc.transferStatus === 'moved-to-ipd') return 'transferred'
  return doc.caseType === 'abc' ? 'active-abc' : 'active-ipd-opd'
}

/** Database form of "open for ordinary changes", repeated in every write filter. */
export const OPEN_CASE = {
  status: { $in: ['active', null] },
  transferStatus: { $ne: 'moved-to-ipd' },
  archivedAt: null,
}

export function versionFilter(version: number) {
  return { version: version === 0 ? { $in: [0, null] } : version }
}

export function assertOpen(doc: CaseData): void {
  const state = caseState(doc)
  if (state === 'active-abc' || state === 'active-ipd-opd') return
  const why = {
    transferred: 'This episode was transferred to IPD and is a historical record',
    released: 'This case is released and locked',
    deceased: 'This case is closed as deceased and locked',
    archived: 'This record is archived',
  }[state]
  throw conflict('CASE_LOCKED', why, { state })
}

export const staleRecord = (currentVersion?: number) =>
  conflict('VERSION_CONFLICT', 'This record was changed by someone else. Reload it and try again.', { currentVersion })

export function assertVersion(doc: CaseData, expected: number): void {
  const current = doc.version ?? 0
  if (current !== expected) throw staleRecord(current)
}

/** What clients see: internal idempotency data removed, version always present. */
export function publicCase(doc: CaseData): CaseData {
  const visible: CaseData = { ...doc, version: doc.version ?? 0 }
  delete visible.transferKey
  delete visible.transferRequestHash
  delete visible.__v
  return visible
}

export async function loadCase(id: string, session?: ClientSession): Promise<CaseData> {
  const doc = await Dog.findById(new Types.ObjectId(id)).session(session ?? null).lean<CaseData>()
  if (!doc) throw notFound()
  return doc
}

/** Conditional write: succeeds only if the record still has the version and state that were checked. */
export async function writeCase(
  session: ClientSession,
  doc: CaseData,
  expectedVersion: number,
  guard: Record<string, unknown>,
  change: { $set?: CaseData; $unset?: CaseData },
): Promise<CaseData> {
  const result = await Dog.updateOne(
    { _id: doc._id, ...versionFilter(expectedVersion), ...guard },
    { ...change, $inc: { version: 1 } },
    { session, runValidators: true },
  )
  if (result.modifiedCount !== 1) throw staleRecord()
  return loadCase(String(doc._id), session)
}
