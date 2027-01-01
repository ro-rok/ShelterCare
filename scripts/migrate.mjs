#!/usr/bin/env node
// Brings records written by earlier versions up to the current shape.
//
//   MONGODB_URI=... npm run migrate -- --db <database>                      report only (default)
//   MONGODB_URI=... npm run migrate -- --db <database> --apply --confirm-db <database>
//
// Options:
//   --repair-transfer-status            re-mark sources whose transfer status was reset to "none"
//   --convert-legacy-wallclock --legacy-before <ISO time>
//                                       fix date-times that were saved as if Indian time were UTC
//
// It only fills fields that are missing, unless one of the options above is given.
// It never runs by itself. Take a backup first; see docs/MIGRATION.md.
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import mongoose from 'mongoose'

const IST_OFFSET_MS = 330 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const LEGACY_TIME_FIELDS = ['lastDripTime', 'lastFeedingTime', 'surgeryTime']
const ACTOR = { userId: 'migration', name: 'Migration tool', role: 'operator' }

const id = value => String(value)
const validDate = value => value instanceof Date && !Number.isNaN(value.getTime())
const utcMidnight = value => validDate(value) && value.getTime() % DAY_MS === 0
const kolkataDay = value => new Date(value.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10)

const MEDIA_ARRAY_FIELDS = ['photos', 'prescriptionImages', 'prescriptionPdfs']
const MEDIA_SCALAR_FIELDS = ['gpsPickupLocationPhoto', 'gpsDropLocationPhoto']

function mediaReferences(doc) {
  const entries = []
  for (const field of MEDIA_ARRAY_FIELDS) {
    if (doc[field] === undefined) continue
    if (!Array.isArray(doc[field])) {
      entries.push({ field, index: null, reference: null, malformed: `${field} is not an array` })
      continue
    }
    doc[field].forEach((reference, index) => {
      entries.push({ field, index, reference, malformed: typeof reference === 'string' && reference ? null : 'empty or non-string reference' })
    })
  }
  for (const field of MEDIA_SCALAR_FIELDS) {
    if (doc[field] !== undefined) entries.push({ field, index: null, reference: doc[field], malformed: typeof doc[field] === 'string' && doc[field] ? null : 'empty or non-string reference' })
  }
  if (doc.bloodTest?.reports !== undefined) {
    if (!Array.isArray(doc.bloodTest.reports)) entries.push({ field: 'bloodTest.reports', index: null, reference: null, malformed: 'bloodTest.reports is not an array' })
    else doc.bloodTest.reports.forEach((report, index) => {
      const reference = report && typeof report.url === 'string' ? report.url : null
      entries.push({ field: 'bloodTest.reports', index, reference, malformed: reference ? null : 'report without a URL' })
    })
  }
  return entries
}

function classifyMediaReference(reference, registration, caseId) {
  if (/^doc:[a-f0-9]{32}$/.test(reference)) {
    if (!registration) return { classification: 'unresolved-registered-reference', action: 'preserve-and-investigate-registry' }
    if (!registration.caseId) return { classification: 'unassociated-registered-reference', action: 'preserve-and-investigate-registry' }
    if (caseId && registration.caseId !== caseId) return { classification: 'registered-case-mismatch', action: 'preserve-and-investigate-ownership' }
    if (registration.state !== 'available' || registration.providerState !== 'confirmed') {
      return { classification: 'registered-unavailable', action: 'preserve-and-review-document-state' }
    }
    return { classification: 'registered-document', action: 'none' }
  }
  try {
    const parsed = new URL(reference)
    if (parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com') {
      return { classification: 'legacy-public-cloudinary', action: 'migration-required-after-explicit-approval' }
    }
    return { classification: 'unsupported-external-reference', action: 'preserve-and-review-manually' }
  } catch {
    return { classification: 'malformed-reference', action: 'preserve-and-review-manually' }
  }
}

export async function migrate(connection, options = {}) {
  const { apply = false, repairTransferStatus = false, convertLegacyWallclock = false, legacyBefore, dropObsoleteIndexes = false } = options
  if (convertLegacyWallclock && !(legacyBefore instanceof Date && !Number.isNaN(legacyBefore.getTime()))) {
    throw new Error('--convert-legacy-wallclock needs --legacy-before <time the new version was deployed>')
  }

  const db = connection.db
  const dogs = db.collection('dogs')
  const users = db.collection('users')
  const audit = db.collection('auditevents')
  const registrations = new Map((await db.collection('documents').find({}).project({ documentId: 1, caseId: 1, state: 1, providerState: 1 }).toArray())
    .map(entry => [entry.documentId, entry]))
  const requestId = randomUUID()
  const changes = {}
  const conflicts = []
  const timeDiagnostics = []
  const documentDiagnostics = []
  const timeFieldSummary = {
    scanned: 0,
    dateOnlyUtcMidnight: 0,
    ambiguousInstantOrLegacyWallclock: 0,
    invalidFormat: 0,
  }
  const diagnosticFor = new Map()
  const count = (name, n = 1) => { changes[name] = (changes[name] ?? 0) + n }
  const report = (kind, recordId, detail) => conflicts.push({ kind, recordId: id(recordId), detail })

  const event = (recordId, caseId, operation, detail, session) =>
    audit.insertOne(
      { recordType: 'case', recordId: id(recordId), caseId, operation, actor: ACTOR, at: new Date(), requestId, changes: detail },
      { session },
    )

  /** A change to existing data and its audit event commit together or not at all. */
  async function atomically(work) {
    const session = await connection.startSession()
    try {
      await session.withTransaction(() => work(session))
    } finally {
      await session.endSession()
    }
  }

  /** Sets one field only where it is absent, so a re-run or a concurrent write is never overwritten. */
  async function fill(collection, filter, field, value, name) {
    count(name)
    if (apply) await collection.updateOne({ ...filter, [field]: { $exists: false } }, { $set: { [field]: value } })
  }

  const all = await dogs.find({}).toArray()
  const byId = new Map(all.map(doc => [id(doc._id), doc]))
  const successors = new Map()
  for (const doc of all) {
    if (doc.transferLink?.direction !== 'ipd-from-abc') continue
    const key = id(doc.transferLink.linkedRecordId)
    successors.set(key, [...(successors.get(key) ?? []), doc])
  }
  const effectiveCaseId = doc => {
    if (doc.caseId) return doc.caseId
    if (doc.transferLink?.direction === 'ipd-from-abc') {
      const source = byId.get(id(doc.transferLink.linkedRecordId))
      if (source) return source.caseId ?? id(source._id)
    }
    return id(doc._id)
  }

  const mediaUse = new Map()
  for (const doc of all) {
    for (const entry of mediaReferences(doc)) {
      if (!entry.reference) continue
      const key = entry.reference
      const use = mediaUse.get(key) ?? { caseIds: new Set(), recordIds: new Set() }
      use.caseIds.add(effectiveCaseId(doc))
      use.recordIds.add(id(doc._id))
      mediaUse.set(key, use)
    }
  }

  for (const doc of all) {
    const filter = { _id: doc._id }
    const own = successors.get(id(doc._id)) ?? []
    const isSuccessor = doc.transferLink?.direction === 'ipd-from-abc'
    const source = isSuccessor ? byId.get(id(doc.transferLink.linkedRecordId)) : null

    if (doc.treatments === undefined) await fill(dogs, filter, 'treatments', [], 'treatments added')
    if (doc.version === undefined) await fill(dogs, filter, 'version', 0, 'version added')

    // Corrections address an entry by id when a day holds more than one.
    const entriesByDay = new Map()
    for (const [index, entry] of (doc.treatments ?? []).entries()) {
      if (entry.date === undefined || entry.date === null) {
        report('treatment-without-date', doc._id, `treatment entry ${index} has no date: it is preserved, but should be reviewed`)
      } else if (!validDate(entry.date)) {
        report('treatment-invalid-date', doc._id, `treatment entry ${index} has an invalid or non-date value: it is preserved, but should be reviewed`)
      } else {
        const day = kolkataDay(entry.date)
        entriesByDay.set(day, [...(entriesByDay.get(day) ?? []), index])
      }
      if (entry.entryId === undefined) {
        const at = { ...filter, [`treatments.${index}.date`]: entry.date ?? null }
        await fill(dogs, at, `treatments.${index}.entryId`, randomUUID(), 'treatment entryId added')
      }
    }
    for (const [day, indexes] of entriesByDay) {
      if (indexes.length > 1) {
        report('duplicate-treatment-day', doc._id, `entries ${indexes.join(', ')} are all on ${day} in Asia/Kolkata; review, do not merge automatically`)
      }
    }

    if (doc.transferStatus === undefined) {
      const direction = doc.transferLink?.direction
      const inferred = direction === 'abc-to-ipd' ? 'moved-to-ipd' : direction === 'ipd-from-abc' ? 'moved-from-abc' : 'none'
      // A source known only through its successor was also transferred.
      await fill(dogs, filter, 'transferStatus', own.length ? 'moved-to-ipd' : inferred, 'transferStatus added')
    } else if (doc.transferStatus !== 'moved-to-ipd' && (doc.transferLink?.direction === 'abc-to-ipd' || own.length)) {
      report('transfer-status-reset', doc._id, `has a successor but transferStatus is "${doc.transferStatus}"`)
      if (repairTransferStatus) {
        count('transferStatus repaired')
        if (apply) {
          await atomically(async session => {
            await dogs.updateOne(filter, { $set: { transferStatus: 'moved-to-ipd' } }, { session })
            await event(doc._id, doc.caseId, 'migration.repair-transfer-status', {
              transferStatus: { before: doc.transferStatus, after: 'moved-to-ipd' },
            }, session)
          })
        }
      }
    }

    if (doc.caseId === undefined) {
      const root = source ?? doc
      await fill(dogs, filter, 'caseId', root.caseId ?? id(root._id), 'caseId added')
    }

    if (doc.transferStatus === 'moved-to-ipd' && doc.transferLink?.direction !== 'abc-to-ipd' && own.length === 0) {
      report('unlinked-transfer', doc._id, 'marked moved-to-ipd but no linked successor was found; review the historical episode by hand')
    }
    if (doc.transferLink && (!doc.transferLink.linkedRecordId || !['abc-to-ipd', 'ipd-from-abc'].includes(doc.transferLink.direction))) {
      report('invalid-transfer-link', doc._id, 'transferLink is incomplete or has an unknown direction')
    }

    if (own.length > 1) {
      report('duplicate-successors', doc._id, `successors ${own.map(s => id(s._id)).join(', ')}: review by hand`)
    }
    if (isSuccessor) {
      if (!source) report('missing-source', doc._id, 'the linked source record does not exist')
      else if ((successors.get(id(source._id)) ?? []).length === 1 && doc.transferSourceId === undefined) {
        await fill(dogs, filter, 'transferSourceId', source._id, 'transferSourceId added')
      }
      if (source && doc.transferSourceId !== undefined && id(doc.transferSourceId) !== id(source._id)) {
        report('inconsistent-transfer-marker', doc._id, `transferSourceId ${id(doc.transferSourceId)} does not match transferLink ${id(source._id)}`)
      }
      if (doc.transferStatus !== undefined && doc.transferStatus !== 'moved-from-abc') {
        report('inconsistent-transfer-marker', doc._id, `successor transferStatus is "${doc.transferStatus}"`)
      }
      const inherited = (doc.treatments ?? []).filter(t => validDate(doc.admissionDate) && validDate(t.date) && t.date < doc.admissionDate)
      if (source && inherited.length && !source.treatments?.length) {
        report('possibly-erased-history', source._id, `successor ${id(doc._id)} holds ${inherited.length} earlier entries; restore from backup if expected`)
      }
    }

    if (doc.severity !== undefined && !['Low', 'Moderate', 'High'].includes(doc.severity)) {
      report('invalid-severity', doc._id, 'severity is not Low, Moderate or High')
    }
    if (doc.status !== undefined && !['active', 'released', 'deceased'].includes(doc.status)) {
      report('invalid-status', doc._id, 'status is not active, released or deceased')
    }

    // Media references are evidence. Classify and report them without deleting, rewriting,
    // merging or contacting the storage provider. Older objects stay as they are until
    // a separately approved migration actually changes provider delivery type.
    const malformedMediaFields = new Set()
    for (const entry of mediaReferences(doc)) {
      if (entry.malformed) {
        malformedMediaFields.add(entry.field)
        documentDiagnostics.push({
          recordId: id(doc._id), caseId: effectiveCaseId(doc), field: entry.field, index: entry.index,
          classification: 'malformed-reference', ownership: 'unknown', action: 'preserve-and-review-manually', detail: entry.malformed,
        })
        continue
      }
      const classified = classifyMediaReference(entry.reference, registrations.get(entry.reference.slice(4)), effectiveCaseId(doc))
      const use = mediaUse.get(entry.reference) ?? { caseIds: new Set(), recordIds: new Set() }
      const ownership = use.caseIds.size > 1 ? 'shared-across-cases' : use.recordIds.size > 1 ? 'copied-across-episodes' : 'single-record'
      documentDiagnostics.push({
        recordId: id(doc._id), caseId: effectiveCaseId(doc), field: entry.field, index: entry.index,
        classification: classified.classification, ownership, action: classified.action,
      })
      if (classified.classification === 'legacy-public-cloudinary') {
        report('legacy-public-cloudinary-document', doc._id, `${entry.field} entry ${entry.index ?? 0} is a public Cloudinary URL; migration requires exact provider evidence and explicit approval`)
      } else if (classified.classification === 'unsupported-external-reference') {
        report('unsupported-external-document-reference', doc._id, `${entry.field} entry ${entry.index ?? 0} is not a registered ShelterCare document`)
      }
      if (ownership === 'shared-across-cases') {
        report('ambiguous-document-ownership', doc._id, `${entry.field} entry ${entry.index ?? 0} is shared by more than one logical case`)
      }
      if (['unresolved-registered-reference', 'unassociated-registered-reference', 'registered-case-mismatch', 'registered-unavailable'].includes(classified.classification)) {
        report('inconsistent-registered-document', doc._id, `${entry.field} entry ${entry.index ?? 0} is ${classified.classification}`)
      }
    }
    for (const field of malformedMediaFields) {
      report('legacy-document-reference', doc._id, `${field} is missing, empty or not a string array in at least one entry`)
    }

    // BSON dates do not record how they were entered. A non-midnight value in a
    // datetime-local field is therefore ambiguous: it may be a real UTC instant,
    // or a wall-clock value stored as UTC by the old server. Midnight values are
    // reported separately and are never converted automatically.
    for (const field of LEGACY_TIME_FIELDS) {
      if (doc[field] === undefined || doc[field] === null) continue
      timeFieldSummary.scanned += 1
      const key = `${id(doc._id)}:${field}`
      if (!validDate(doc[field])) {
        timeFieldSummary.invalidFormat += 1
        report('legacy-time-invalid-format', doc._id, `${field} is not a valid BSON Date; no automatic conversion is possible`)
        const diagnostic = { recordId: id(doc._id), field, stored: String(doc[field]), classification: 'invalid-format', conversion: 'not-eligible' }
        timeDiagnostics.push(diagnostic)
        diagnosticFor.set(key, diagnostic)
        continue
      }
      const classification = utcMidnight(doc[field]) ? 'date-only-utc-midnight' : 'ambiguous-instant-or-legacy-wallclock'
      timeFieldSummary[classification === 'date-only-utc-midnight' ? 'dateOnlyUtcMidnight' : 'ambiguousInstantOrLegacyWallclock'] += 1
      const diagnostic = { recordId: id(doc._id), field, stored: doc[field].toISOString(), classification, conversion: 'not-requested' }
      timeDiagnostics.push(diagnostic)
      diagnosticFor.set(key, diagnostic)
    }
  }

  // Inverse registry check: an available case-owned registration that no episode references
  // is inconsistent even though no case media entry points at it. It is diagnostic only;
  // cleanup remains the separate non-destructive reconciliation workflow.
  for (const registration of registrations.values()) {
    if (registration.state !== 'available' || registration.providerState !== 'confirmed' || !registration.caseId) continue
    const reference = `doc:${registration.documentId}`
    if (!mediaUse.has(reference)) {
      documentDiagnostics.push({
        recordId: registration.recordId ?? 'registry-only', caseId: registration.caseId, field: 'registry', index: null,
        classification: 'registered-not-referenced', ownership: 'registry-only', action: 'preserve-and-investigate-case-association',
      })
      report('inconsistent-registered-document', registration.recordId ?? registration.documentId, `registered document ${registration.documentId} is case-owned but not referenced by any episode`)
    }
  }

  for (const user of await users.find({}).toArray()) {
    if (user.authVersion === undefined) await fill(users, { _id: user._id }, 'authVersion', 0, 'account authVersion added')
    // Every administrator needs a human check after an upgrade.
    if (user.is_admin) report('review-administrator', user._id, user.email)
    if (!String(user.password).startsWith('$2')) report('unhashed-password', user._id, 'reset this password')
  }

  if (convertLegacyWallclock) {
    const marker = 'migration.convert-wallclock'
    const done = new Set((await audit.find({ operation: marker }, { projection: { recordId: 1 } }).toArray()).map(e => e.recordId))
    for (const doc of all) {
      const candidates = LEGACY_TIME_FIELDS.filter(field => validDate(doc[field]) && doc[field] < legacyBefore)
      if (!candidates.length) continue
      const diagnose = (field, conversion) => {
        const diagnostic = diagnosticFor.get(`${id(doc._id)}:${field}`)
        if (diagnostic) diagnostic.conversion = conversion
      }
      if (done.has(id(doc._id))) {
        candidates.forEach(field => diagnose(field, 'already-converted'))
        continue
      }
      if (!(doc.updatedAt instanceof Date) || doc.updatedAt >= legacyBefore) {
        candidates.forEach(field => diagnose(field, 'skipped-after-cutoff'))
        report('wallclock-skipped', doc._id, 'changed after the cut-off: check its times by hand')
        continue
      }
      const fields = []
      for (const field of candidates) {
        if (utcMidnight(doc[field])) {
          diagnose(field, 'skipped-date-only')
          report('wallclock-date-only-skipped', doc._id, `${field} is exactly UTC midnight and may be date-only; not converted automatically`)
        } else {
          diagnose(field, 'eligible')
          fields.push(field)
        }
      }
      if (!fields.length) continue
      count('legacy date-times converted', fields.length)
      if (!apply) continue
      const next = Object.fromEntries(fields.map(field => [field, new Date(doc[field].getTime() - IST_OFFSET_MS)]))
      const detail = Object.fromEntries(fields.map(field => [field, { before: doc[field], after: next[field] }]))
      // The change and its marker commit together, so an interrupted run never shifts twice.
      await atomically(async session => {
        await dogs.updateOne({ _id: doc._id }, { $set: next }, { session })
        await event(doc._id, doc.caseId, marker, detail, session)
      })
    }
  }

  if (apply) {
    // Built here so that a problem shows up now rather than on the first write after deployment.
    const sourceConflict = conflicts.some(c => c.kind === 'duplicate-successors')
    for (const field of sourceConflict ? ['transferKey'] : ['transferSourceId', 'transferKey']) {
      await dogs.createIndex({ [field]: 1 }, { unique: true, partialFilterExpression: { [field]: { $exists: true } } })
    }
  }

  // Stage 4 removed indexes no query uses. Mongoose builds missing indexes but never drops
  // them, so the obsolete ones would keep taxing every write forever. Dropping is opt-in
  // (--drop-obsolete-indexes together with --apply), report-only by default, and limited
  // to the exact names the analysis retired.
  const obsoleteIndexes = ['treatments.date_1', 'status_1', 'status_1_archivedAt_1_updatedAt_1', 'status_1_admissionDate_1', 'operation_1_at_-1__id_-1']
  const existingIndexes = await dogs.indexes()
  const indexReport = []
  for (const name of obsoleteIndexes) {
    const present = existingIndexes.some(index => index.name === name)
    if (!present) {
      indexReport.push({ name, status: 'absent' })
    } else if (!dropObsoleteIndexes) {
      indexReport.push({ name, status: 'present-would-drop' })
    } else {
      await dogs.dropIndex(name)
      indexReport.push({ name, status: 'dropped' })
    }
  }

  const documentMigration = documentDiagnostics.reduce((summary, item) => {
    summary.total += 1
    summary[item.classification] = (summary[item.classification] ?? 0) + 1
    if (item.ownership === 'shared-across-cases') summary.sharedAcrossCases += 1
    return summary
  }, { total: 0, sharedAcrossCases: 0 })

  return { applied: apply, records: all.length, changes, conflicts, timeFieldSummary, timeDiagnostics, documentMigration, documentDiagnostics, indexReport }
}

async function main() {
  const fail = message => {
    console.error(message)
    process.exit(1)
  }
  const { values } = parseArgs({
    options: {
      db: { type: 'string' },
      apply: { type: 'boolean' },
      'confirm-db': { type: 'string' },
      'repair-transfer-status': { type: 'boolean' },
      'convert-legacy-wallclock': { type: 'boolean' },
      'legacy-before': { type: 'string' },
      'drop-obsolete-indexes': { type: 'boolean' },
    },
  })
  const uri = process.env.MONGODB_URI
  if (!uri || !values.db) fail('Set MONGODB_URI and pass --db <database>')
  if (values.apply && values['confirm-db'] !== values.db) fail('--apply needs --confirm-db with the same database name')

  await mongoose.connect(uri, { dbName: values.db, serverSelectionTimeoutMS: 10_000 })
  try {
    console.log(`Database "${values.db}" on ${mongoose.connection.host}: ${values.apply ? 'APPLYING' : 'dry run, nothing will be written'}`)
    const result = await migrate(mongoose.connection, {
      apply: values.apply,
      repairTransferStatus: values['repair-transfer-status'],
      convertLegacyWallclock: values['convert-legacy-wallclock'],
      legacyBefore: values['legacy-before'] ? new Date(values['legacy-before']) : undefined,
      dropObsoleteIndexes: values['drop-obsolete-indexes'] && values.apply,
    })
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await mongoose.disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message)
    process.exit(1)
  })
}
