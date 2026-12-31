import type { ClientSession } from 'mongoose'
import RegisteredDocument from '@/models/DocumentRegistry'
import { conflict, forbidden, invalid } from '../api/errors'
import { documentIdFromReference, isDocumentReference } from '../documents/references'
import type { Actor } from '../security/session'
import { recordAudit } from './audit'
import { assertOpen, type CaseData } from './caseState'
import { DOCUMENT_FIELD_DEFINITIONS, assertDocumentFieldPermission, type DocumentField } from './documents'

const ARRAY_FIELDS: DocumentField[] = ['photos', 'prescriptionImages', 'prescriptionPdfs']
const SCALAR_FIELDS: DocumentField[] = ['gpsPickupLocationPhoto', 'gpsDropLocationPhoto']
const ALL_FIELDS: DocumentField[] = [...ARRAY_FIELDS, 'bloodTest.reports', ...SCALAR_FIELDS]
const MAX_DOCUMENTS_PER_CASE = 50

function referencesFor(doc: CaseData, field: DocumentField): string[] {
  if (field === 'bloodTest.reports') return (doc.bloodTest?.reports ?? []).map((report: CaseData) => report.url).filter(Boolean)
  const value = doc[field]
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && Boolean(item))
  return typeof value === 'string' && value ? [value] : []
}

function countMedia(doc: CaseData) {
  return ALL_FIELDS.reduce((total, field) => total + referencesFor(doc, field).length, 0)
}

function fieldCapacity(after: CaseData) {
  if (countMedia(after) > MAX_DOCUMENTS_PER_CASE) throw conflict('DOCUMENT_LIMIT', `A case can have at most ${MAX_DOCUMENTS_PER_CASE} documents`)
  for (const field of ALL_FIELDS) {
    const count = referencesFor(after, field).length
    if (count > DOCUMENT_FIELD_DEFINITIONS[field].max) {
      throw conflict('DOCUMENT_LIMIT', `A case can have at most ${DOCUMENT_FIELD_DEFINITIONS[field].max} ${DOCUMENT_FIELD_DEFINITIONS[field].label}`)
    }
  }
}

/**
 * Validates registered references added by a case write and attaches them in the same
 * transaction as that write. Removing a registered reference through an ordinary case
 * update is forbidden: detachment is a separate audited correction. The same
 * invariant protects legacy exact references already stored on historical records.
 */
export async function syncDocumentReferences(
  session: ClientSession,
  actor: Actor,
  requestId: string,
  before: CaseData,
  after: CaseData,
  target: { recordId: string; caseId: string },
): Promise<void> {
  const added: Array<{ field: DocumentField; reference: string; documentId: string }> = []
  const removedProtected: Array<{ field: DocumentField; reference: string }> = []
  const addedDocumentIds = new Set<string>()

  for (const field of ALL_FIELDS) {
    const beforeRefs = referencesFor(before, field)
    const afterRefs = referencesFor(after, field)
    const beforeSet = new Set(beforeRefs)
    const afterSet = new Set(afterRefs)
    for (const reference of afterRefs) {
      if (!isDocumentReference(reference)) continue
      const documentId = documentIdFromReference(reference)
      if (!documentId) throw invalid('Invalid document reference')
      if (!beforeSet.has(reference)) {
        if (addedDocumentIds.has(documentId)) throw invalid('The same document cannot be associated more than once')
        addedDocumentIds.add(documentId)
        added.push({ field, reference, documentId })
      }
    }
    for (const reference of beforeRefs) {
      if (!afterSet.has(reference)) removedProtected.push({ field, reference })
    }
  }

  if (removedProtected.length) {
    throw conflict('DOCUMENT_DETACH_REQUIRED', 'Registered documents must be detached through the audited document-detachment endpoint', {
      documentIds: removedProtected.filter(item => isDocumentReference(item.reference)).map(item => item.reference.slice(4)),
    })
  }
  if (!added.length) return
  fieldCapacity(after)

  // Documents are clinical evidence; adding them to a terminal or archived episode is not
  // an ordinary upload path. Historical corrections may change text without adding files.
  assertOpen(after)
  const attachmentEvents = []
  for (const item of added) {
    assertDocumentFieldPermission(actor, item.field)
    const document = await RegisteredDocument.findOne({ documentId: item.documentId }).session(session)
    if (!document) throw invalid('Document reference does not exist')
    if (document.state !== 'available' || document.providerState !== 'confirmed') {
      throw conflict('DOCUMENT_UNAVAILABLE', 'The referenced upload is not available for association')
    }
    if (document.recordId && document.recordId !== target.recordId) {
      throw conflict('DOCUMENT_CASE_MISMATCH', 'This document is already associated with another record')
    }
    if (document.caseId && document.caseId !== target.caseId) {
      throw conflict('DOCUMENT_CASE_MISMATCH', 'This document is already associated with another case')
    }
    if (document.field && document.field !== item.field) {
      throw conflict('DOCUMENT_FIELD_MISMATCH', 'This document is already associated with a different document category')
    }
    if (!document.recordId) {
      if (document.uploadedBy?.userId !== actor.id && actor.designation !== 'doctor') {
        throw forbidden('Only the uploading staff member or a doctor can associate an unattached document')
      }
      const changed = await RegisteredDocument.updateOne(
        { documentId: item.documentId, state: 'available', recordId: { $exists: false }, version: document.version },
        {
          $set: {
            recordId: target.recordId,
            caseId: target.caseId,
            field: item.field,
            episodeIds: [target.recordId],
            attachedAt: new Date(),
          },
          $inc: { version: 1 },
        },
        { session },
      )
      if (changed.modifiedCount !== 1) {
        throw conflict('DOCUMENT_STATE_CONFLICT', 'This document changed while it was being associated')
      }
      attachmentEvents.push({
        recordType: 'document' as const,
        recordId: item.documentId,
        caseId: target.caseId,
        operation: 'document.attach',
        changes: { recordId: target.recordId, field: item.field },
      })
    }
  }
  if (attachmentEvents.length) await recordAudit(session, actor, requestId, attachmentEvents)
}

/** All registered references present on a case-shaped object. */
export function registeredReferences(doc: CaseData): string[] {
  return ALL_FIELDS.flatMap(field => referencesFor(doc, field)).filter(isDocumentReference)
}
