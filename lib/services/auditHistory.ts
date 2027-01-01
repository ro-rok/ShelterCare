import AuditEvent from '@/models/AuditEvent'
import type { z } from 'zod'
import type { adminAuditQuerySchema, caseAuditQuerySchema } from '../api/auditValidation'
import { loadCase, type CaseData } from './caseState'

const SECRET_KEY = /password|secret|token|session|cookie|credential/i
const PERSONAL_KEYS = new Set(['reporter', 'feedername', 'feedercontact', 'contact', 'address', 'email'])
const MAX_DEPTH = 8
const MAX_ARRAY = 50

/** Defence in depth: even a malformed legacy audit document must not leak credentials or contact details. */
export function sanitizeAuditValue(value: unknown, key = '', depth = 0): unknown {
  if (SECRET_KEY.test(key) || PERSONAL_KEYS.has(key.toLowerCase())) return { redacted: true }
  if (value === null || value === undefined || typeof value !== 'object') return value
  if (value instanceof Date) return value
  if (depth >= MAX_DEPTH) return '[truncated]'
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ARRAY).map(item => sanitizeAuditValue(item, '', depth + 1))
    return value.length > MAX_ARRAY ? [...items, `[${value.length - MAX_ARRAY} more omitted]`] : items
  }
  const object = value as Record<string, unknown>
  // This is already the privacy-preserving shape written by the application.
  if (object.changed === true && object.redacted === true) return { changed: true, redacted: true }
  return Object.fromEntries(
    Object.entries(object).map(([childKey, child]) => [childKey, sanitizeAuditValue(child, childKey, depth + 1)]),
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function publicAuditEvent(event: any) {
  return {
    id: String(event._id),
    recordType: event.recordType,
    recordId: event.recordId,
    caseId: event.caseId,
    operation: event.operation,
    actor: event.actor ? { userId: event.actor.userId, name: event.actor.name, role: event.actor.role } : undefined,
    at: event.at,
    reason: event.reason,
    changes: sanitizeAuditValue(event.changes ?? {}) as Record<string, unknown>,
  }
}

function commonFilter(input: { operation?: string; recordId?: string; actorId?: string; from?: Date; to?: Date }) {
  const filter: CaseData = {}
  if (input.operation) filter.operation = input.operation
  if (input.recordId) filter.recordId = input.recordId
  if (input.actorId) filter['actor.userId'] = input.actorId
  if (input.from || input.to) filter.at = { ...(input.from ? { $gte: input.from } : {}), ...(input.to ? { $lte: input.to } : {}) }
  return filter
}

async function page(filter: CaseData, input: { page: number; limit: number }) {
  const [events, total] = await Promise.all([
    AuditEvent.find(filter).sort({ at: -1, _id: -1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(),
    AuditEvent.countDocuments(filter),
  ])
  return {
    items: events.map(publicAuditEvent),
    total,
    page: input.page,
    pages: Math.ceil(total / input.limit),
    limit: input.limit,
  }
}

/**
 * Events for the animal's whole case, not only this physical episode. If a legacy
 * transfer predates shared caseIds, the direct transfer link is included too.
 */
export async function caseAuditHistory(recordId: string, input: z.output<typeof caseAuditQuerySchema>) {
  const doc = await loadCase(recordId)
  const recordIds = new Set([recordId])
  if (doc.transferLink?.linkedRecordId) recordIds.add(String(doc.transferLink.linkedRecordId))
  const scope: CaseData = doc.caseId
    ? { $or: [{ caseId: doc.caseId }, { recordId: { $in: [...recordIds] } }] }
    : { recordId: { $in: [...recordIds] } }
  return page({ $and: [scope, commonFilter(input)] }, input)
}

/** Staff-account and security events only. This is deliberately not generic audit-document access. */
export async function adminAuditHistory(input: z.output<typeof adminAuditQuerySchema>) {
  const recordType = input.recordType ?? { $in: ['staff', 'security'] }
  return page({ $and: [{ recordType }, commonFilter(input)] }, input)
}
