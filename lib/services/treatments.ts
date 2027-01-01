import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import { conflict, invalid, notFound, ApiError } from '../api/errors'
import type { treatmentCorrectionSchema, treatmentSchema } from '../api/validation'
import { dayToDate, shelterDay, today, validShelterDay } from '../domain/calendar'
import type { Actor } from '../security/session'
import { actorRef, recordAudit } from './audit'
import { OPEN_CASE, assertOpen, assertVersion, loadCase, publicCase, writeCase, type CaseData } from './caseState'
import { inTransaction } from './transaction'

const entriesOf = (doc: CaseData): CaseData[] => doc.treatments ?? []

/** Records today's entry. Earlier days are locked; see correctTreatment. */
export async function recordTreatment(actor: Actor, id: string, input: z.output<typeof treatmentSchema>, requestId: string) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    assertOpen(doc)
    assertVersion(doc, input.expectedVersion)

    const day = today()
    if (input.date && input.date > day) throw invalid('Cannot add treatment for future dates')
    if (input.date && input.date < day) {
      throw new ApiError(403, 'PAST_LOCKED', 'Past treatment entries can only be changed by an audited correction')
    }
    if (doc.admissionDate && shelterDay(doc.admissionDate) > day) throw invalid('Treatment cannot predate admission')

    const entries = entriesOf(doc)
    // Entries inherited from a source episode are never overwritten by the successor.
    const index = entries.findIndex(entry => !entry.origin && validShelterDay(entry.date) === day)
    const previous = index >= 0 ? entries[index] : null
    if (previous?.text === input.text) {
      return { treatment: previous, record: publicCase(doc) }
    }

    const entry: CaseData = {
      entryId: previous?.entryId ?? randomUUID(),
      date: previous?.date ?? dayToDate(day),
      text: input.text,
      enteredBy: actorRef(actor),
      enteredAt: new Date(),
      revision: previous ? (previous.revision ?? 1) + 1 : 1,
    }
    const treatments = previous ? entries.map((item, i) => (i === index ? entry : item)) : [...entries, entry]

    const updated = await writeCase(session, doc, input.expectedVersion, OPEN_CASE, { $set: { treatments } })
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'treatment.record',
      changes: { treatment: { before: previous, after: entry } },
    }])
    return { treatment: entry, record: publicCase(updated) }
  })
}

/** Doctor-only correction of any day, with a reason. Keeps the original author. */
export async function correctTreatment(
  actor: Actor,
  id: string,
  input: z.output<typeof treatmentCorrectionSchema>,
  requestId: string,
) {
  return inTransaction(async session => {
    const doc = await loadCase(id, session)
    if (doc.archivedAt) throw conflict('CASE_LOCKED', 'This record is archived', { state: 'archived' })
    assertVersion(doc, input.expectedVersion)
    if (input.date > today()) throw invalid('Cannot add treatment for future dates')

    const entries = entriesOf(doc)
    const onDay = entries.filter(entry => validShelterDay(entry.date) === input.date)
    let matches = input.entryId ? onDay.filter(entry => entry.entryId === input.entryId) : onDay.filter(entry => !entry.origin)
    if (!input.entryId && !matches.length) matches = onDay
    if (input.entryId && !matches.length) throw notFound('Treatment entry')
    if (matches.length > 1) throw conflict('AMBIGUOUS_ENTRY', 'Several entries exist for this day: give the entryId')

    const previous = matches[0] ?? null
    let entry: CaseData
    if (previous) {
      entry = {
        ...previous,
        entryId: previous.entryId ?? randomUUID(),
        text: input.text,
        revision: (previous.revision ?? 1) + 1,
        correctedBy: actorRef(actor),
        correctedAt: new Date(),
      }
    } else {
      const closedOn = doc.status === 'released' ? doc.releaseDate : doc.status === 'deceased' ? doc.deceased?.date : null
      if (!doc.admissionDate || input.date < shelterDay(doc.admissionDate) || (closedOn && input.date > shelterDay(closedOn))) {
        throw invalid('The date is outside this episode')
      }
      entry = {
        entryId: randomUUID(),
        date: dayToDate(input.date),
        text: input.text,
        enteredBy: actorRef(actor),
        enteredAt: new Date(),
        revision: 1,
        lateEntry: true,
      }
    }
    const treatments = previous
      ? entries.map(item => (item === previous ? entry : item))
      : [...entries, entry].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

    const updated = await writeCase(session, doc, input.expectedVersion, { archivedAt: null }, { $set: { treatments } })
    await recordAudit(session, actor, requestId, [{
      recordType: 'case', recordId: id, caseId: doc.caseId, operation: 'treatment.correct', reason: input.reason,
      changes: { treatment: { before: previous, after: entry } },
    }])
    return { treatment: entry, record: publicCase(updated) }
  })
}
