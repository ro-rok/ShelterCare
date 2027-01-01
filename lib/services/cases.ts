import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import type { z } from 'zod'
import AdmissionRequest from '@/models/AdmissionRequest'
import Dog from '@/models/Dog'
import { computeSeverity } from '@/utils/severity'
import { conflict, forbidden, invalid } from '../api/errors'
import type { archiveSchema, correctCaseSchema, createCaseSchema, deceasedSchema, releaseSchema, reopenSchema, updateCaseSchema } from '../api/validation'
import { dayToDate, shelterDay, today } from '../domain/calendar'
import { comparable } from '../domain/compare'
import { PARAVET_APPEND_ONLY_FIELDS, PARAVET_RESTRICTED_AT_ADMISSION, PARAVET_UPDATE_FIELDS } from '../domain/fields'
import type { Actor } from '../security/session'
import { actorRef, recordAudit } from './audit'
import { OPEN_CASE, assertOpen, assertVersion, loadCase, publicCase, writeCase, type CaseData } from './caseState'
import { assertMediaUrls, auditChanges, changedFields, stampReports, toUpdate } from './changes'
import { syncDocumentReferences } from './documentRefs'
import { admissionRequestHash } from './idempotency'
import { ensureIndexes, inTransaction } from './transaction'

const paravetDenied = (fields: string[]) => forbidden(`Paravets cannot set or change: ${fields.join(', ')}`)

function assertNotBeforeAdmission(doc: CaseData, date: Date, label: string) {
  if (doc.admissionDate && shelterDay(date) < shelterDay(doc.admissionDate)) {
    throw invalid(`${label} cannot be before the admission date`)
  }
}

interface AdmissionOutcome {
  record: CaseData
  replayed: boolean
}

async function committedAdmission(key: string, requestHash: string): Promise<AdmissionOutcome | null> {
  const stored = await AdmissionRequest.findOne({ key }).lean()
  if (!stored) return null
  if (stored.requestHash !== requestHash) {
    throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different admission')
  }
  return { record: stored.response, replayed: true }
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** After an ambiguous commit error, give a simultaneous winner a few chances to become visible. */
async function committedAdmissionAfterError(key: string, requestHash: string): Promise<AdmissionOutcome | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const committed = await committedAdmission(key, requestHash)
    if (committed) return committed
    await pause(20)
  }
  return null
}

export async function admitCase(actor: Actor, input: z.output<typeof createCaseSchema>, idempotencyKey: string, requestId: string): Promise<AdmissionOutcome> {
  const admissionKey = `${actor.id}:${idempotencyKey}`
  const requestHash = admissionRequestHash(input)
  const given: CaseData = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null && value !== undefined),
  )

  if (actor.designation === 'paravet') {
    const restricted = PARAVET_RESTRICTED_AT_ADMISSION.filter(field => comparable(given[field]) !== undefined)
    const order = given.bloodTest
    if (order && (order.required || order.tests?.length || order.lastReportDate)) restricted.push('bloodTest')
    if (restricted.length) throw paravetDenied(restricted)
  }
  if (input.caseType === 'abc' && (!input.tokenNumber || !input.admissionDate)) {
    throw invalid('ABC admissions need a token number and an admission date')
  }
  assertMediaUrls({}, given)

  const data = stampReports({}, given)
  const name = data.name || (data.caseType === 'abc' && data.tokenNumber ? `ABC-${data.tokenNumber}` : 'Unknown')
  const record: CaseData = {
    ...data,
    _id: new Types.ObjectId(),
    name,
    // Existing rule: severity at admission follows the recorded conditions.
    severity: computeSeverity(data.generalCondition ?? []),
    status: 'active',
    transferStatus: 'none',
    treatments: [],
    caseId: randomUUID(),
    version: 0,
    admittedBy: { userId: actor.id, role: actor.designation },
  }

  await ensureIndexes()
  const earlier = await committedAdmission(admissionKey, requestHash)
  if (earlier) return earlier

  try {
    return await inTransaction(async session => {
      await Dog.create([record], { session })
      await syncDocumentReferences(session, actor, requestId, {}, record, { recordId: String(record._id), caseId: record.caseId })
      const committed = publicCase(await loadCase(String(record._id), session))
      await AdmissionRequest.create([{
        key: admissionKey,
        actorId: actor.id,
        requestHash,
        recordId: String(record._id),
        response: committed,
      }], { session })
      await recordAudit(session, actor, requestId, [{
        recordType: 'case',
        recordId: String(record._id),
        caseId: record.caseId,
        operation: 'case.admit',
        changes: { caseType: record.caseType, severity: record.severity },
      }])
      return { record: committed, replayed: false }
    })
  } catch (error) {
    // The commit may have succeeded even though the driver saw an error, or a
    // concurrent duplicate of this same request may have won. Return that result.
    const committed = await committedAdmissionAfterError(admissionKey, requestHash)
    if (committed) return committed
    throw error
  }
}

export async function updateCase(actor: Actor, id: string, input: z.output<typeof updateCaseSchema>, requestId: string) {
  const { expectedVersion, ...requested } = input
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    assertOpen(doc)
    assertVersion(doc, expectedVersion)
    assertMediaUrls(doc, requested)

    const patch = stampReports(doc, requested)
    const fields = changedFields(doc, patch)
    if (!fields.length) return publicCase(doc)

    if (actor.designation === 'paravet') {
      const restricted = fields.filter(field => !PARAVET_UPDATE_FIELDS.includes(field))
      if (restricted.length) throw paravetDenied(restricted)
      for (const field of PARAVET_APPEND_ONLY_FIELDS) {
        if (fields.includes(field) && !(doc[field] ?? []).every((item: string) => patch[field]?.includes(item))) {
          throw forbidden(`Paravets can add to ${field} but not remove from it`)
        }
      }
    }
    // Existing rule, applied only when the conditions actually change.
    if (fields.includes('generalCondition')) {
      patch.severity = computeSeverity(patch.generalCondition ?? [])
      if (patch.severity !== doc.severity && !fields.includes('severity')) fields.push('severity')
    }

    const next = { ...doc, ...patch }
    await syncDocumentReferences(session, actor, requestId, doc, next, { recordId: id, caseId: doc.caseId ?? id })
    const updated = await writeCase(session, doc, expectedVersion, OPEN_CASE, toUpdate(patch, fields))
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.update',
      changes: auditChanges(doc, patch, fields),
    }])
    return publicCase(updated)
  })
}

export async function releaseCase(actor: Actor, id: string, input: z.output<typeof releaseSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    assertOpen(doc)
    assertVersion(doc, input.expectedVersion)
    const releaseDate = input.releaseDate ?? dayToDate(today())
    assertNotBeforeAdmission(doc, releaseDate, 'Release date')

    const $set: CaseData = { status: 'released', releaseDate }
    if (input.dropBackBy) $set.dropBackBy = input.dropBackBy
    if (input.vaccinationDate) $set.vaccinationDate = input.vaccinationDate

    const updated = await writeCase(session, doc, input.expectedVersion, OPEN_CASE, { $set })
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.release',
      changes: auditChanges(doc, $set, Object.keys($set)),
    }])
    return publicCase(updated)
  })
}

export async function markDeceased(actor: Actor, id: string, input: z.output<typeof deceasedSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    assertOpen(doc)
    assertVersion(doc, input.expectedVersion)
    const date = input.date ?? dayToDate(today())
    assertNotBeforeAdmission(doc, date, 'Date of death')

    const $set = { status: 'deceased', deceased: { date, cause: input.cause } }
    const updated = await writeCase(session, doc, input.expectedVersion, OPEN_CASE, { $set })
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.deceased',
      changes: auditChanges(doc, $set, Object.keys($set)),
    }])
    return publicCase(updated)
  })
}

/** Fixes a historical mistake on any unarchived record. Never changes status or transfer links. */
export async function correctCase(actor: Actor, id: string, input: z.output<typeof correctCaseSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    if (doc.archivedAt) throw conflict('CASE_LOCKED', 'This record is archived', { state: 'archived' })
    assertVersion(doc, input.expectedVersion)
    const requested: CaseData = input.changes
    if (requested.releaseDate && doc.status !== 'released') throw invalid('Only a released case has a release date')
    if (requested.deceased && doc.status !== 'deceased') throw invalid('Only a deceased case has a date and cause of death')
    assertMediaUrls(doc, requested)

    const patch = stampReports(doc, requested)
    const fields = changedFields(doc, patch)
    if (!fields.length) throw invalid('The correction does not change anything')
    if (fields.includes('generalCondition') && !fields.includes('severity')) {
      patch.severity = computeSeverity(patch.generalCondition ?? [])
      if (patch.severity !== doc.severity) fields.push('severity')
    }
    const next = { ...doc, ...patch }
    if (next.releaseDate) assertNotBeforeAdmission(next, next.releaseDate, 'Release date')
    if (next.deceased?.date) assertNotBeforeAdmission(next, next.deceased.date, 'Date of death')

    await syncDocumentReferences(session, actor, requestId, doc, next, { recordId: id, caseId: doc.caseId ?? id })
    const updated = await writeCase(session, doc, input.expectedVersion, { archivedAt: null }, toUpdate(patch, fields))
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.correct',
      reason: input.reason, changes: auditChanges(doc, patch, fields),
    }])
    return publicCase(updated)
  })
}


/** Administrator correction for a case closed by mistake. The closure itself remains in history. */
export async function reopenCase(actor: Actor, id: string, input: z.output<typeof reopenSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    if (doc.archivedAt) throw conflict('CASE_LOCKED', 'This record is archived', { state: 'archived' })
    if (doc.transferStatus === 'moved-to-ipd' || doc.transferLink?.direction === 'abc-to-ipd') {
      throw conflict('INVALID_TRANSITION', 'A transferred ABC episode is historical and cannot be reopened')
    }
    if (doc.status !== 'released' && doc.status !== 'deceased') {
      throw conflict('INVALID_TRANSITION', 'Only a released or deceased case can be reopened')
    }
    assertVersion(doc, input.expectedVersion)

    // Legacy data can be missing the source-side transfer marker even when a successor
    // still points back. Treat that inverse link as proof that this is a historical episode.
    const linkedIds = [doc._id, String(doc._id)]
    const successor = await Dog.collection.findOne({
      $or: [
        { transferSourceId: { $in: linkedIds } },
        { 'transferLink.linkedRecordId': { $in: linkedIds }, 'transferLink.direction': 'ipd-from-abc' },
      ],
    }, { session }) as CaseData | null
    if (successor) {
      throw conflict('INVALID_TRANSITION', 'A transferred ABC episode is historical and cannot be reopened', {
        conflictingRecordId: String(successor._id),
      })
    }

    // Two episodes of the same animal case must not be active at once. Invalid or missing
    // legacy status values are treated as potentially active here: reopening fails closed.
    if (doc.caseId) {
      const activeConflict = await Dog.findOne({
        _id: { $ne: doc._id },
        caseId: doc.caseId,
        archivedAt: null,
        status: { $nin: ['released', 'deceased'] },
        transferStatus: { $ne: 'moved-to-ipd' },
      }).session(session).lean<CaseData>()
      if (activeConflict) {
        throw conflict('CONFLICTING_ACTIVE_CASE', 'Another episode of this case is already active', {
          conflictingRecordId: String(activeConflict._id),
        })
      }
    }

    const closure: CaseData = {
      status: doc.status,
      reopenedBy: actorRef(actor),
      reopenedAt: new Date(),
      reopenReason: input.reason,
    }
    if (doc.releaseDate !== undefined) closure.releaseDate = doc.releaseDate
    if (doc.deceased !== undefined) closure.deceased = doc.deceased
    const closureBefore: CaseData = {}
    if (doc.releaseDate !== undefined) closureBefore.releaseDate = doc.releaseDate
    if (doc.deceased !== undefined) closureBefore.deceased = doc.deceased

    const updated = await writeCase(
      session,
      doc,
      input.expectedVersion,
      { status: doc.status, archivedAt: null, transferStatus: { $ne: 'moved-to-ipd' } },
      {
        $set: { status: 'active', closureHistory: [...(doc.closureHistory ?? []), closure] },
        $unset: { releaseDate: 1, deceased: 1 },
      },
    )
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.reopen', reason: input.reason,
      changes: {
        status: { before: doc.status, after: 'active' },
        closure: { before: closureBefore, preservedIn: 'closureHistory' },
        caseType: { resumed: doc.caseType ?? 'ipd-opd' },
      },
    }])
    return publicCase(updated)
  })
}

/** Replaces deletion: the record is hidden from working lists and frozen, never removed. */
export async function archiveCase(actor: Actor, id: string, input: z.output<typeof archiveSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    if (doc.archivedAt) throw conflict('CASE_LOCKED', 'This record is already archived', { state: 'archived' })
    assertVersion(doc, input.expectedVersion)
    const $set = { archivedAt: new Date(), archivedBy: actorRef(actor), archiveReason: input.reason }
    const updated = await writeCase(session, doc, input.expectedVersion, { archivedAt: null }, { $set })
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'case.archive', reason: input.reason,
    }])
    return publicCase(updated)
  })
}
