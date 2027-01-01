import { createHash, randomBytes } from 'node:crypto'
import Dog from '@/models/Dog'
import RegisteredDocument, { type RegisteredDocumentRecord } from '@/models/DocumentRegistry'
import DocumentUploadRate from '@/models/DocumentUploadRate'
import { ApiError, conflict, forbidden, invalid, notFound } from '../api/errors'
import { documentReference, isDocumentReference } from '../documents/references'
import { cloudinaryDocumentProvider, getDocumentProvider, type DocumentProvider, type ProviderUploadResult } from '../documents/provider'
import type { SecureUploadInput } from '../documents/validation'
import { assertStorageConfigured } from '../uploads/files'
import type { Actor } from '../security/session'
import { actorRef, recordAudit } from './audit'
import { OPEN_CASE, assertOpen, loadCase, publicCase, writeCase, type CaseData } from './caseState'
import { ensureIndexes, inTransaction } from './transaction'

export const DOCUMENT_FIELD_DEFINITIONS = {
  photos: { kind: 'image', multiple: true, paravet: true, max: 20, label: 'animal photos' },
  prescriptionImages: { kind: 'image', multiple: true, paravet: true, max: 20, label: 'prescription images' },
  prescriptionPdfs: { kind: 'pdf', multiple: true, paravet: false, max: 10, label: 'prescription PDFs' },
  'bloodTest.reports': { kind: 'pdf', multiple: true, paravet: false, max: 10, label: 'blood-test reports' },
  gpsPickupLocationPhoto: { kind: 'image', multiple: false, paravet: true, max: 1, label: 'GPS pickup photo' },
  gpsDropLocationPhoto: { kind: 'image', multiple: false, paravet: true, max: 1, label: 'GPS drop photo' },
} as const

export type DocumentField = keyof typeof DOCUMENT_FIELD_DEFINITIONS
const DOCUMENT_FIELDS = Object.keys(DOCUMENT_FIELD_DEFINITIONS) as DocumentField[]
const MAX_DOCUMENTS_PER_CASE = 50
const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000
const UPLOAD_RATE_LIMIT = 12
const UNATTACHED_ORPHAN_GRACE_MS = 7 * 24 * 60 * 60 * 1000
const UNCERTAIN_GRACE_MS = 10 * 60 * 1000
const UPLOAD_LEASE_MS = 2 * 60 * 1000
const PROVIDER_CALL_TIMEOUT_MS = 60 * 1000

export function assertDocumentField(value: unknown): asserts value is DocumentField {
  if (typeof value !== 'string' || !DOCUMENT_FIELDS.includes(value as DocumentField)) {
    throw invalid(`field must be one of: ${DOCUMENT_FIELDS.join(', ')}`)
  }
}

export function assertDocumentFieldPermission(actor: Actor, field: DocumentField): void {
  const definition = DOCUMENT_FIELD_DEFINITIONS[field]
  if (actor.designation === 'paravet' && !definition.paravet) {
    throw forbidden(`Paravets cannot upload ${definition.label}`)
  }
}

function requestHash(input: SecureUploadInput, field: DocumentField, recordId: string | undefined, sha256: string) {
  return createHash('sha256').update(JSON.stringify({
    sha256,
    field,
    recordId: recordId ?? null,
    filename: input.filename,
    mimeType: input.content.mimeType,
  })).digest('hex')
}

function providerPublicId(documentId: string, kind: 'image' | 'pdf') {
  const base = `sheltercare/documents/${documentId}`
  return kind === 'pdf' ? `${base}.pdf` : base
}

export function publicDocument(doc: RegisteredDocumentRecord | CaseData) {
  return {
    documentId: doc.documentId,
    reference: documentReference(doc.documentId),
    caseId: doc.caseId,
    recordId: doc.recordId,
    field: doc.field,
    kind: doc.kind,
    mimeType: doc.mimeType,
    bytes: doc.bytes,
    originalFilename: doc.originalFilename,
    state: doc.state,
    uploadedBy: doc.uploadedBy ? { userId: doc.uploadedBy.userId, name: doc.uploadedBy.name, role: doc.uploadedBy.role } : undefined,
    uploadedAt: doc.uploadedAt,
    attachedAt: doc.attachedAt,
    detachedAt: doc.detachedAt,
    version: doc.version ?? 0,
  }
}

export async function consumeUploadRate(actorId: string, now = new Date()) {
  const key = `document-upload:${actorId}`
  await DocumentUploadRate.deleteOne({ _id: key, expiresAt: { $lte: now } })
  const run = () => DocumentUploadRate.findOneAndUpdate(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + UPLOAD_RATE_WINDOW_MS) } },
    { upsert: true, returnDocument: 'after' },
  ).lean()
  let entry
  try {
    entry = await run()
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
    entry = await run()
  }
  if (entry && entry.count > UPLOAD_RATE_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((entry.expiresAt.getTime() - now.getTime()) / 1000))
    throw new ApiError(429, 'RATE_LIMITED', 'Too many document uploads. Try again later.', { retryAfter })
  }
}

function mediaCount(doc: CaseData) {
  return (doc.photos ?? []).length + (doc.prescriptionImages ?? []).length + (doc.prescriptionPdfs ?? []).length +
    (doc.bloodTest?.reports ?? []).length + (doc.gpsPickupLocationPhoto ? 1 : 0) + (doc.gpsDropLocationPhoto ? 1 : 0)
}

function fieldCount(doc: CaseData, field: DocumentField) {
  if (field === 'bloodTest.reports') return (doc.bloodTest?.reports ?? []).length
  const value = doc[field]
  return Array.isArray(value) ? value.length : value ? 1 : 0
}

function assertCapacity(doc: CaseData, field: DocumentField, adding = 1) {
  if (mediaCount(doc) + adding > MAX_DOCUMENTS_PER_CASE) {
    throw conflict('DOCUMENT_LIMIT', `A case can have at most ${MAX_DOCUMENTS_PER_CASE} documents`)
  }
  const definition = DOCUMENT_FIELD_DEFINITIONS[field]
  if (fieldCount(doc, field) + adding > definition.max) {
    throw conflict('DOCUMENT_LIMIT', `A case can have at most ${definition.max} ${definition.label}`)
  }
}

function assertCaseCanReceive(doc: CaseData, field: DocumentField) {
  assertOpen(doc)
  assertCapacity(doc, field)
  const definition = DOCUMENT_FIELD_DEFINITIONS[field]
  if (!definition.multiple && doc[field] && doc[field] !== undefined) {
    throw conflict('DOCUMENT_CONFLICT', `${definition.label} is already associated with this case`)
  }
}

const unsetUploadLease = { uploadLeaseOwner: 1, uploadLeaseId: 1, uploadLeaseExpiresAt: 1 }

/**
 * A short database lease prevents two concurrent retries from uploading the same bytes.
 * It is fencing for provider contact only; final database attachment remains transactional.
 */
async function acquireUploadLease(documentId: string, now = new Date(), leaseMs = UPLOAD_LEASE_MS): Promise<string> {
  const leaseId = randomBytes(16).toString('hex')
  const result = await RegisteredDocument.updateOne(
    {
      documentId,
      state: { $in: ['pending-upload', 'cleanup-pending'] },
      providerState: { $ne: 'confirmed' },
      $or: [{ uploadLeaseExpiresAt: { $lte: now } }, { uploadLeaseExpiresAt: { $exists: false } }, { uploadLeaseExpiresAt: null }],
    },
    {
      $set: {
        state: 'cleanup-pending',
        providerState: 'uncertain',
        uploadLeaseOwner: 'document-upload',
        uploadLeaseId: leaseId,
        uploadLeaseExpiresAt: new Date(now.getTime() + leaseMs),
      },
      $inc: { version: 1 },
    },
  )
  if (result.modifiedCount !== 1) {
    throw conflict('UPLOAD_IN_PROGRESS', 'The same upload is already being processed. Retry with the same Idempotency-Key shortly.', { retryAfter: 5 })
  }
  return leaseId
}

async function releaseUploadLease(documentId: string, leaseId: string) {
  await RegisteredDocument.updateOne({ documentId, uploadLeaseId: leaseId }, { $unset: unsetUploadLease, $inc: { version: 1 } })
}

async function markDefiniteFailure(documentId: string, leaseId: string, failureClass: string) {
  await RegisteredDocument.updateOne(
    { documentId, state: 'cleanup-pending', uploadLeaseId: leaseId },
    { $set: { state: 'failed', providerState: 'not-contacted', failureClass }, $unset: unsetUploadLease, $inc: { version: 1 } },
  )
}

function providerTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<T>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('provider call timed out') as Error & { definite?: boolean; failureClass?: string }
      error.definite = false
      error.failureClass = 'timeout'
      reject(error)
    }, timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => { if (timer) clearTimeout(timer) })
}

function applyCaseReference(caseDoc: CaseData, field: DocumentField, reference: string, filename: string | undefined, uploadedAt: Date) {
  const definition = DOCUMENT_FIELD_DEFINITIONS[field]
  if (field === 'bloodTest.reports') {
    const bloodTest = { ...(caseDoc.bloodTest ?? { required: false }) }
    const reports = [...(bloodTest.reports ?? [])]
    if (!reports.some((report: CaseData) => report.url === reference)) {
      reports.push({ url: reference, filename: filename ?? 'document.pdf', uploadedAt })
    }
    bloodTest.reports = reports
    return { bloodTest }
  }
  if (definition.multiple) {
    const values = [...(caseDoc[field] ?? [])]
    if (!values.includes(reference)) values.push(reference)
    return { [field]: values }
  }
  return { [field]: reference }
}

/**
 * Attaches a successfully stored document and its case metadata in one transaction.
 * The provider upload happened before this transaction; the registry state records that fact.
 */
async function finalizeAttachedUpload(
  actor: Actor,
  documentId: string,
  recordId: string,
  field: DocumentField,
  providerResult: ProviderUploadResult,
  requestId: string,
  uploadLeaseId?: string,
) {
  return inTransaction(async session => {
    const stored = await RegisteredDocument.findOne({ documentId }).session(session)
    if (!stored) throw notFound('Document')
    if (!['cleanup-pending', 'available'].includes(stored.state)) {
      throw conflict('DOCUMENT_STATE_CONFLICT', 'This upload cannot be attached in its current state')
    }
    const caseDoc = await loadCase(recordId, session)
    assertCaseCanReceive(caseDoc, field)
    assertDocumentFieldPermission(actor, field)

    const reference = documentReference(documentId)
    const alreadyInCase = field === 'bloodTest.reports'
      ? (caseDoc.bloodTest?.reports ?? []).some((report: CaseData) => report.url === reference)
      : DOCUMENT_FIELD_DEFINITIONS[field].multiple
        ? (caseDoc[field] ?? []).includes(reference)
        : caseDoc[field] === reference

    let updatedCase = caseDoc
    if (!alreadyInCase) {
      const patch = applyCaseReference(caseDoc, field, reference, stored.originalFilename, stored.uploadedAt)
      updatedCase = await writeCase(session, caseDoc, caseDoc.version ?? 0, OPEN_CASE, { $set: patch })
    }
    const attached = await RegisteredDocument.updateOne(
      { documentId, version: stored.version, ...(uploadLeaseId ? { uploadLeaseId } : {}) },
      {
        $set: {
          state: 'available',
          providerState: 'confirmed',
          providerAssetId: providerResult.providerAssetId,
          recordId,
          caseId: caseDoc.caseId ?? recordId,
          field,
          attachedAt: stored.attachedAt ?? new Date(),
        },
        $addToSet: { episodeIds: recordId },
        $unset: { failureClass: 1, finalizationErrorClass: 1, ...unsetUploadLease },
        $inc: { version: 1 },
      },
      { session },
    )
    if (attached.modifiedCount !== 1) throw conflict('DOCUMENT_STATE_CONFLICT', 'This document changed while it was being attached')
    if (!alreadyInCase) {
      await recordAudit(session, actor, requestId, [
        {
          recordType: 'document', recordId: documentId, caseId: caseDoc.caseId ?? recordId, operation: 'document.attach',
          changes: { recordId, field, provider: 'cloudinary' },
        },
        {
          recordType: 'case', recordId, caseId: caseDoc.caseId ?? recordId, operation: 'document.attach',
          changes: { field, documentId },
        },
      ])
    }
    const refreshed = await RegisteredDocument.findOne({ documentId }).session(session).lean()
    return { document: publicDocument(refreshed!), record: publicCase(updatedCase), replayed: alreadyInCase }
  })
}

async function finalizeUnattachedUpload(documentId: string, providerResult: ProviderUploadResult, uploadLeaseId?: string) {
  const result = await RegisteredDocument.findOneAndUpdate(
    { documentId, state: { $in: ['cleanup-pending', 'available'] }, ...(uploadLeaseId ? { uploadLeaseId } : {}) },
    {
      $set: { state: 'available', providerState: 'confirmed', providerAssetId: providerResult.providerAssetId },
      $unset: { failureClass: 1, finalizationErrorClass: 1, ...unsetUploadLease },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean()
  if (!result) throw conflict('DOCUMENT_STATE_CONFLICT', 'This upload cannot be finalized in its current state')
  return result
}

export interface DocumentUploadOutcome {
  document: ReturnType<typeof publicDocument>
  record?: CaseData
  replayed: boolean
}

/** Durable upload intent → idempotent authenticated-provider upload → transactional association. */
export async function uploadDocument(
  actor: Actor,
  input: SecureUploadInput,
  options: { idempotencyKey: string; field: unknown; recordId?: string; uploadLeaseMs?: number; providerTimeoutMs?: number },
  requestId: string,
  provider: DocumentProvider = getDocumentProvider(),
): Promise<DocumentUploadOutcome> {
  await ensureIndexes()
  assertDocumentField(options.field)
  const field = options.field
  assertDocumentFieldPermission(actor, field)
  if (DOCUMENT_FIELD_DEFINITIONS[field].kind !== input.content.kind) {
    throw invalid(`${DOCUMENT_FIELD_DEFINITIONS[field].label} require ${DOCUMENT_FIELD_DEFINITIONS[field].kind} files`)
  }
  const recordId = options.recordId
  if (recordId && !/^[a-f0-9]{24}$/i.test(recordId)) throw invalid('Invalid record identifier')

  if (provider === cloudinaryDocumentProvider) assertStorageConfigured()
  const sha256 = createHash('sha256').update(input.buffer).digest('hex')
  const uploadKey = `${actor.id}:${options.idempotencyKey}`
  const hash = requestHash(input, field, recordId, sha256)
  const existing = await RegisteredDocument.findOne({ uploadKey }).lean()
  if (existing && existing.requestHash !== hash) {
    throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different document upload')
  }
  if (existing?.state === 'available') {
    const sameAttachment = (!recordId && !existing.recordId) || (recordId && existing.recordId === recordId)
    if (sameAttachment) return { document: publicDocument(existing), replayed: true }
    if (existing.recordId && recordId !== existing.recordId) {
      throw conflict('DOCUMENT_CASE_MISMATCH', 'This document is already attached to another case record')
    }
  }
  if (existing?.state === 'detached') {
    throw conflict('DOCUMENT_DETACHED', 'This upload was detached and cannot be replayed')
  }

  let caseId: string | undefined
  if (recordId) {
    const target = await loadCase(recordId)
    assertCaseCanReceive(target, field)
    caseId = target.caseId ?? recordId
  }

  let documentId = existing?.documentId as string | undefined
  if (!existing) {
    documentId = randomBytes(16).toString('hex')
    const publicId = providerPublicId(documentId, input.content.kind)
    try {
      await RegisteredDocument.create({
        documentId,
        uploadKey,
        requestHash: hash,
        caseId,
        recordId,
        field,
        kind: input.content.kind,
        provider: 'cloudinary',
        providerPublicId: publicId,
        resourceType: input.content.kind === 'pdf' ? 'raw' : 'image',
        deliveryType: 'authenticated',
        sha256,
        bytes: input.buffer.length,
        mimeType: input.content.mimeType,
        extension: input.content.extension,
        originalFilename: input.filename,
        uploadedBy: { userId: actor.id, name: actor.name, role: actor.isAdmin ? 'admin-doctor' : actor.designation },
        uploadedAt: new Date(),
        state: 'pending-upload',
        providerState: 'not-contacted',
        version: 0,
      })
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error
      const raced = await RegisteredDocument.findOne({ uploadKey }).lean()
      if (!raced || raced.requestHash !== hash) {
        throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different document upload')
      }
      if (raced.state === 'available') {
        const sameAttachment = (!recordId && !raced.recordId) || (recordId && raced.recordId === recordId)
        if (sameAttachment) return { document: publicDocument(raced), replayed: true }
      }
      throw conflict('UPLOAD_IN_PROGRESS', 'The same upload is already being processed. Retry with the same Idempotency-Key.', { retryAfter: 1 })
    }
  }

  if (!documentId) throw new Error('document identity missing')
  const activeDocumentId = documentId
  const stored = await RegisteredDocument.findOne({ documentId: activeDocumentId }).lean()
  if (!stored) throw notFound('Document')
  if (stored.state === 'failed') throw conflict('UPLOAD_FAILED', 'The provider definitively rejected this upload. Create a new upload instead of retrying it.')

  let providerResult: ProviderUploadResult | undefined
  let uploadLeaseId: string | undefined
  if (stored.providerState === 'confirmed') {
    // A confirmed provider write must never be uploaded again during recovery. Only the
    // database association/finalization is replayed.
    providerResult = { providerPublicId: stored.providerPublicId, providerAssetId: stored.providerAssetId, existing: true }
  } else {
    const firstAttempt = stored.state === 'pending-upload' && stored.providerState === 'not-contacted'
    const leaseMs = Math.max(50, Math.min(options.uploadLeaseMs ?? UPLOAD_LEASE_MS, UPLOAD_LEASE_MS))
    const providerTimeoutMs = Math.max(50, Math.min(options.providerTimeoutMs ?? PROVIDER_CALL_TIMEOUT_MS, PROVIDER_CALL_TIMEOUT_MS))
    uploadLeaseId = await acquireUploadLease(activeDocumentId, new Date(), leaseMs)
    const heartbeat = setInterval(() => {
      void RegisteredDocument.updateOne(
        { documentId: activeDocumentId, uploadLeaseId },
        { $set: { uploadLeaseExpiresAt: new Date(Date.now() + leaseMs) } },
      ).catch(() => undefined)
    }, Math.max(10, Math.floor(leaseMs / 3)))
    heartbeat.unref()
    try {
      if (!firstAttempt) {
        // A retry after a lost/ambiguous response first reconciles the deterministic public
        // identity. If the asset is already present, the bytes are not uploaded again.
        const inspection = await providerTimeout(provider.inspect(stored.providerPublicId, input.content.kind === 'pdf' ? 'raw' : 'image'), providerTimeoutMs)
        if (inspection.state === 'exists') {
          providerResult = { providerPublicId: stored.providerPublicId, providerAssetId: inspection.providerAssetId, existing: true }
        } else if (inspection.state === 'unknown') {
          const error = new Error('provider inspection inconclusive') as Error & { definite?: boolean; failureClass?: string }
          error.definite = false
          error.failureClass = 'provider-inspection-unknown'
          throw error
        }
      }
      if (!providerResult) {
        providerResult = await providerTimeout(provider.upload({
          publicId: stored.providerPublicId,
          buffer: input.buffer,
          mimeType: input.content.mimeType,
          resourceType: input.content.kind === 'pdf' ? 'raw' : 'image',
          deliveryType: 'authenticated',
        }), providerTimeoutMs)
      }
    } catch (error) {
      const shaped = error as { definite?: boolean; failureClass?: string }
      if (shaped.definite) await markDefiniteFailure(activeDocumentId, uploadLeaseId, shaped.failureClass ?? 'provider-validation')
      else await releaseUploadLease(activeDocumentId, uploadLeaseId)
      throw new ApiError(502, shaped.definite ? 'PROVIDER_REJECTED' : 'PROVIDER_OUTCOME_UNKNOWN', 'The document provider could not confirm the upload')
    } finally {
      clearInterval(heartbeat)
    }

    if (!providerResult || providerResult.providerPublicId !== stored.providerPublicId) {
      await RegisteredDocument.updateOne(
        { documentId: activeDocumentId, state: 'cleanup-pending', uploadLeaseId },
        { $set: { failureClass: 'provider-identity-mismatch' }, $unset: unsetUploadLease, $inc: { version: 1 } },
      )
      throw new ApiError(502, 'PROVIDER_OUTCOME_UNKNOWN', 'The storage provider returned an inconsistent asset identity')
    }

    // Persist provider confirmation before final association. The lease-id filter fences a
    // worker whose lease expired and was reacquired by a concurrent retry.
    let confirmed
    try {
      confirmed = await RegisteredDocument.updateOne(
        { documentId: activeDocumentId, state: 'cleanup-pending', uploadLeaseId },
        { $set: { providerState: 'confirmed', providerAssetId: providerResult.providerAssetId }, $inc: { version: 1 } },
      )
    } catch (error) {
      await releaseUploadLease(activeDocumentId, uploadLeaseId)
      throw error
    }
    if (confirmed.modifiedCount !== 1) {
      throw new ApiError(502, 'PROVIDER_OUTCOME_UNKNOWN', 'The storage provider outcome could not be recorded safely')
    }
  }

  if (!providerResult) throw new ApiError(502, 'PROVIDER_OUTCOME_UNKNOWN', 'The storage provider outcome could not be confirmed')
  if (recordId) {
    try {
      return await finalizeAttachedUpload(actor, activeDocumentId, recordId, field, providerResult, requestId, uploadLeaseId)
    } catch (error) {
      await RegisteredDocument.updateOne(
        { documentId: activeDocumentId, state: 'cleanup-pending', ...(uploadLeaseId ? { uploadLeaseId } : {}) },
        {
          $set: { finalizationErrorClass: error instanceof ApiError ? error.code : 'unknown' },
          ...(uploadLeaseId ? { $unset: unsetUploadLease } : {}),
          $inc: { version: 1 },
        },
      )
      throw error
    }
  }
  const finalized = await finalizeUnattachedUpload(activeDocumentId, providerResult, uploadLeaseId)
  return { document: publicDocument(finalized), replayed: Boolean(existing) }
}

export async function loadRegisteredDocument(documentId: string) {
  if (!/^[a-f0-9]{32}$/.test(documentId)) throw invalid('Invalid document identifier')
  const doc = await RegisteredDocument.findOne({ documentId }).lean()
  if (!doc) throw notFound('Document')
  return doc
}

/** Metadata for a case document is visible to staff who can read cases; unattached uploads are owner/doctor only. */
export async function documentMetadataFor(actor: Actor, documentId: string) {
  const doc = await loadRegisteredDocument(documentId)
  if (!doc.caseId && doc.uploadedBy.userId !== actor.id && actor.designation !== 'doctor') throw notFound('Document')
  if (doc.state === 'detached' && actor.designation !== 'doctor') throw notFound('Document')
  return publicDocument(doc)
}

/** Returns a short-lived private provider URL. The caller must already have been authorized. */
export async function documentContentUrl(actor: Actor, documentId: string, provider: DocumentProvider = getDocumentProvider()) {
  const doc = await loadRegisteredDocument(documentId)
  if (!doc.caseId && doc.uploadedBy.userId !== actor.id && actor.designation !== 'doctor') throw notFound('Document')
  if (doc.state === 'detached') {
    if (actor.designation !== 'doctor') throw notFound('Document')
    throw conflict('DOCUMENT_DETACHED', 'This document was detached and is not available through ordinary case access')
  }
  if (doc.state !== 'available' || doc.providerState !== 'confirmed') throw conflict('DOCUMENT_UNAVAILABLE', 'This document is not available')
  const expiresAt = Math.floor(Date.now() / 1000) + 60
  return provider.privateDownloadUrl({ publicId: doc.providerPublicId, resourceType: doc.resourceType, extension: doc.extension, expiresAt })
}

export interface DetachInput {
  expectedVersion: number
  reason: string
  confirmation: 'DETACH'
}

/** Doctor-only correction: metadata and history remain; the provider object is not deleted. */
export async function detachDocument(actor: Actor, documentId: string, input: DetachInput, requestId: string) {
  return inTransaction(async session => {
    const stored = await RegisteredDocument.findOne({ documentId }).session(session)
    if (!stored) throw notFound('Document')
    if ((stored.version ?? 0) !== input.expectedVersion) {
      throw conflict('VERSION_CONFLICT', 'This document was changed by someone else. Reload it and try again.', { currentVersion: stored.version ?? 0 })
    }
    if (stored.state === 'detached') throw conflict('DOCUMENT_DETACHED', 'This document is already detached')
    if (stored.state !== 'available') throw conflict('DOCUMENT_STATE_CONFLICT', 'Only an available document can be detached')

    const now = new Date()
    const changed = await RegisteredDocument.updateOne(
      { documentId, version: input.expectedVersion, state: 'available' },
      {
        $set: { state: 'detached', detachedAt: now, detachedBy: actorRef(actor), detachReason: input.reason },
        $inc: { version: 1 },
      },
      { session },
    )
    if (changed.modifiedCount !== 1) throw conflict('VERSION_CONFLICT', 'This document was changed by someone else. Reload it and try again.')

    const reference = documentReference(documentId)
    // The pull scope deliberately includes archived records: detaching is an audited
    // correction, and a reference left behind in a frozen record would dangle forever.
    const scope: CaseData = stored.caseId ? { caseId: stored.caseId } : { _id: stored.recordId }
    const arrayReference = {
      ...scope,
      $or: [
        { photos: reference },
        { prescriptionImages: reference },
        { prescriptionPdfs: reference },
        { 'bloodTest.reports.url': reference },
      ],
    }
    await Dog.updateMany(arrayReference, {
      $pull: {
        photos: reference,
        prescriptionImages: reference,
        prescriptionPdfs: reference,
        'bloodTest.reports': { url: reference },
      },
      $inc: { version: 1 },
    }, { session })
    await Dog.updateMany({ ...scope, gpsPickupLocationPhoto: reference }, { $unset: { gpsPickupLocationPhoto: 1 }, $inc: { version: 1 } }, { session })
    await Dog.updateMany({ ...scope, gpsDropLocationPhoto: reference }, { $unset: { gpsDropLocationPhoto: 1 }, $inc: { version: 1 } }, { session })

    const affected = await Dog.findOne({
      ...(stored.caseId ? { caseId: stored.caseId } : { _id: stored.recordId }),
      archivedAt: null,
      status: 'active',
      transferStatus: { $ne: 'moved-to-ipd' },
    }).session(session).lean<CaseData>() ?? await Dog.findOne({ _id: stored.recordId }).session(session).lean<CaseData>()
    await recordAudit(session, actor, requestId, [
      {
        recordType: 'document', recordId: documentId, caseId: stored.caseId, operation: 'document.detach', reason: input.reason,
        changes: { state: { before: 'available', after: 'detached' }, field: stored.field, recordId: stored.recordId },
      },
      ...(affected ? [{
        recordType: 'case' as const, recordId: String(affected._id), caseId: stored.caseId, operation: 'document.detach', reason: input.reason,
        changes: { documentId, field: stored.field },
      }] : []),
    ])
    const refreshed = await RegisteredDocument.findOne({ documentId }).session(session).lean()
    return publicDocument(refreshed!)
  })
}


export interface ReconcileResult {
  dryRun: boolean
  inspected: number
  finalized: number
  failed: number
  orphanCandidates: string[]
  uncertainRemaining: string[]
  wouldFinalize: string[]
  wouldFail: string[]
  providerDeletesAttempted: number
}

/**
 * Bounded reconciliation. It never deletes historical attached medical documents. Provider
 * deletion is intentionally not implemented in Stage 3 because no owner-approved retention
 * policy exists; unassociated temporary assets are reported instead.
 */
export async function reconcileDocuments(
  { dryRun = true, limit = 25, now = new Date() }: { dryRun?: boolean; limit?: number; now?: Date } = {},
  provider: DocumentProvider = getDocumentProvider(),
): Promise<ReconcileResult> {
  const bounded = Math.max(1, Math.min(limit, 100))
  const uncertainBefore = new Date(now.getTime() - UNCERTAIN_GRACE_MS)
  const orphanBefore = new Date(now.getTime() - UNATTACHED_ORPHAN_GRACE_MS)
  const uncertain = await RegisteredDocument.find({
    state: 'cleanup-pending',
    updatedAt: { $lt: uncertainBefore },
  }).sort({ updatedAt: 1 }).limit(bounded).lean()

  const result: ReconcileResult = {
    dryRun,
    inspected: 0,
    finalized: 0,
    failed: 0,
    orphanCandidates: [],
    uncertainRemaining: [],
    wouldFinalize: [],
    wouldFail: [],
    providerDeletesAttempted: 0,
  }

  for (const doc of uncertain) {
    result.inspected += 1
    const inspection = await provider.inspect(doc.providerPublicId, doc.resourceType)
    if (inspection.state === 'unknown') {
      result.uncertainRemaining.push(doc.documentId)
      continue
    }
    if (inspection.state === 'missing') result.wouldFail.push(doc.documentId)
    else if (!doc.recordId) result.wouldFinalize.push(doc.documentId)
    const intendedAttachmentRemaining = inspection.state === 'exists' && Boolean(doc.recordId)
    if (intendedAttachmentRemaining) result.uncertainRemaining.push(doc.documentId)
    if (dryRun) continue
    if (inspection.state === 'missing') {
      await RegisteredDocument.updateOne(
        { documentId: doc.documentId, state: 'cleanup-pending' },
        { $set: { state: 'failed', providerState: 'not-contacted', failureClass: 'provider-not-found' }, $unset: unsetUploadLease, $inc: { version: 1 } },
      )
      result.failed += 1
    } else if (!doc.recordId) {
      await RegisteredDocument.updateOne(
        { documentId: doc.documentId, state: 'cleanup-pending' },
        { $set: { state: 'available', providerState: 'confirmed', providerAssetId: inspection.providerAssetId }, $unset: unsetUploadLease, $inc: { version: 1 } },
      )
      result.finalized += 1
    }
  }

  const orphans = await RegisteredDocument.find({
    state: 'available',
    recordId: { $exists: false },
    attachedAt: { $exists: false },
    uploadedAt: { $lt: orphanBefore },
  }).sort({ uploadedAt: 1 }).limit(bounded).lean()
  result.orphanCandidates = orphans.map(doc => doc.documentId)
  return result
}

export interface LegacyDetachInput {
  expectedVersion: number
  field: DocumentField
  url: string
  reason: string
  confirmation: 'DETACH'
}

/**
 * Audited correction for pre-registry public references. It removes only an exact reference
 * already present in the logical case. No provider deletion or URL rewriting is attempted.
 */
export async function detachLegacyDocument(actor: Actor, recordId: string, input: LegacyDetachInput, requestId: string) {
  return inTransaction(async session => {
    const target = await loadCase(recordId, session)
    if (target.archivedAt) throw conflict('CASE_LOCKED', 'This record is archived', { state: 'archived' })
    if ((target.version ?? 0) !== input.expectedVersion) {
      throw conflict('VERSION_CONFLICT', 'This record was changed by someone else. Reload it and try again.', { currentVersion: target.version ?? 0 })
    }
    const caseId = target.caseId ?? recordId
    const scope = { caseId, archivedAt: null }
    const url = input.url
    if (isDocumentReference(url)) throw invalid('Registered documents must use the registered document-detachment endpoint')
    const field = input.field
    const existsFilter = field === 'bloodTest.reports'
      ? { ...scope, 'bloodTest.reports.url': url }
      : DOCUMENT_FIELD_DEFINITIONS[field].multiple
        ? { ...scope, [field]: url }
        : { ...scope, [field]: url }
    const existing = await Dog.findOne(existsFilter).session(session).lean<CaseData>()
    if (!existing) throw notFound('Document reference')

    const changed = field === 'bloodTest.reports'
      ? await Dog.updateMany(existsFilter, { $pull: { 'bloodTest.reports': { url } }, $inc: { version: 1 } }, { session })
      : DOCUMENT_FIELD_DEFINITIONS[field].multiple
        ? await Dog.updateMany(existsFilter, { $pull: { [field]: url }, $inc: { version: 1 } }, { session })
        : await Dog.updateMany(existsFilter, { $unset: { [field]: 1 }, $inc: { version: 1 } }, { session })
    if (!changed.matchedCount) throw conflict('DOCUMENT_STATE_CONFLICT', 'This document reference changed while it was being detached')
    await recordAudit(session, actor, requestId, [{
      recordType: 'case',
      recordId,
      caseId,
      operation: 'document.detach-legacy',
      reason: input.reason,
      changes: { field, reference: { present: true, legacyPublicUrl: true }, detachedEpisodes: 'logical-case' },
    }])
    return { detached: true, field, legacy: true }
  })
}
