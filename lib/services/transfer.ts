// ABC to IPD transfer: two linked records, one transaction.
//
// Guarantees, and what enforces each:
//  - at most one successor per source: unique index on transferSourceId, plus a
//    conditional update of the source that requires it to be open and unchanged;
//  - a repeated request returns the first result: unique transferKey stored on the
//    successor in the same commit;
//  - no half-transfer: source update, successor insert and audit events commit together.
import { createHash } from 'node:crypto'
import { Types } from 'mongoose'
import type { z } from 'zod'
import Dog from '@/models/Dog'
import { conflict, invalid } from '../api/errors'
import type { transferSchema } from '../api/validation'
import { mapAbcToIpd } from '../domain/transferMapping'
import type { Actor } from '../security/session'
import RegisteredDocument from '@/models/DocumentRegistry'
import { registeredReferences } from './documentRefs'
import { documentIdFromReference } from '../documents/references'
import { actorRef, recordAudit } from './audit'
import { OPEN_CASE, assertOpen, assertVersion, loadCase, publicCase, writeCase, type CaseData } from './caseState'
import { ensureIndexes, inTransaction } from './transaction'

export interface TransferResult {
  abcRecord: CaseData
  ipdRecord: CaseData
  replayed: boolean
}

const alreadyTransferred = (linkedRecordId?: unknown) =>
  conflict('ALREADY_TRANSFERRED', 'This dog has already been transferred', {
    linkedRecordId: linkedRecordId ? String(linkedRecordId) : undefined,
  })

/** Rebuilds the outcome of a transfer this request (same key) already committed. */
async function committedResult(transferKey: string, requestHash: string, sourceId: string): Promise<TransferResult | null> {
  const successor = await Dog.findOne({ transferKey }).lean<CaseData>()
  if (!successor) return null
  if (successor.transferRequestHash !== requestHash) {
    throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different transfer')
  }
  return { abcRecord: publicCase(await loadCase(sourceId)), ipdRecord: publicCase(successor), replayed: true }
}

export async function transferToIpd(
  actor: Actor,
  sourceId: string,
  input: z.output<typeof transferSchema>,
  idempotencyKey: string,
  requestId: string,
): Promise<TransferResult> {
  const transferKey = `${actor.id}:${idempotencyKey}`
  const requestHash = createHash('sha256').update(JSON.stringify([sourceId, input.severity])).digest('hex')

  await ensureIndexes()
  const earlier = await committedResult(transferKey, requestHash, sourceId)
  if (earlier) return earlier

  try {
    const result = await inTransaction(async session => {
      const source = await loadCase(sourceId, session)
      if (source.transferStatus === 'moved-to-ipd') throw alreadyTransferred(source.transferLink?.linkedRecordId)
      if (source.caseType !== 'abc') throw conflict('INVALID_TRANSITION', 'Only ABC dogs can be transferred to IPD')
      assertOpen(source)
      if (!source.admissionDate) throw invalid('Cannot transfer: missing admission date')
      if (!source.tokenNumber) throw invalid('Cannot transfer: missing token number')

      // Also catches successors created before transferSourceId existed.
      const linkedIds = [source._id, String(source._id)]
      const existing = await Dog.collection.findOne({
        $or: [
          { transferSourceId: { $in: linkedIds } },
          { 'transferLink.linkedRecordId': { $in: linkedIds }, 'transferLink.direction': 'ipd-from-abc' },
        ],
      }, { session })
      if (existing) throw alreadyTransferred(existing._id)
      assertVersion(source, input.expectedVersion)

      const now = new Date()
      const successorId = new Types.ObjectId()
      const doctor = actorRef(actor)
      const caseId: string = source.caseId || String(source._id)

      const updatedSource = await writeCase(session, source, input.expectedVersion, { ...OPEN_CASE, caseType: 'abc' }, {
        $set: {
          caseId,
          transferStatus: 'moved-to-ipd',
          transferLink: { linkedRecordId: successorId, transferDate: now, transferredBy: doctor, direction: 'abc-to-ipd' },
        },
      })
      await Dog.create(
        [{
          ...mapAbcToIpd(source, input.severity, doctor, now),
          _id: successorId,
          caseId,
          transferSourceId: source._id,
          transferKey,
          transferRequestHash: requestHash,
        }],
        { session },
      )
      const documentIds = [...new Set(registeredReferences(source).map(reference => documentIdFromReference(reference)).filter((id): id is string => Boolean(id)))]
      if (documentIds.length) {
        const updatedDocuments = await RegisteredDocument.updateMany(
          { documentId: { $in: documentIds }, state: 'available', providerState: 'confirmed', caseId },
          { $addToSet: { episodeIds: String(successorId) }, $inc: { version: 1 } },
          { session },
        )
        if (updatedDocuments.matchedCount !== documentIds.length) {
          throw conflict('DOCUMENT_REGISTRY_INCONSISTENT', 'A registered document reference has no registry entry')
        }
      }
      await recordAudit(session, actor, requestId, [
        {
          recordType: 'case', recordId: sourceId, caseId, operation: 'case.transfer-out',
          changes: { successorId: String(successorId), severity: input.severity },
        },
        {
          recordType: 'case', recordId: String(successorId), caseId, operation: 'case.transfer-in',
          changes: { sourceId, severity: input.severity },
        },
      ])
      return { abcRecord: publicCase(updatedSource), ipdRecord: publicCase(await loadCase(String(successorId), session)) }
    })
    return { ...result, replayed: false }
  } catch (error) {
    // The commit can succeed although we saw an error (lost reply, or a concurrent
    // duplicate of this same request won). The stored key tells us which happened.
    const committed = await committedResult(transferKey, requestHash, sourceId)
    if (committed) return committed
    if ((error as { code?: number }).code === 11000) throw alreadyTransferred()
    throw error
  }
}
