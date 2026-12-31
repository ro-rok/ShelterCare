import { z } from 'zod'
import { parseDateTime } from '../domain/calendar'

const auditTime = z.string().max(40).transform((value, context) => {
  const parsed = parseDateTime(value)
  if (!parsed) {
    context.addIssue({ code: 'custom', message: 'Invalid date and time' })
    return z.NEVER
  }
  return parsed
})

const base = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  operation: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,80}$/, 'Unsupported operation filter').optional(),
  recordId: z.string().trim().min(1).max(100).optional(),
  actorId: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid actor id').optional(),
  from: auditTime.optional(),
  to: auditTime.optional(),
} as const

const ordered = <T extends z.ZodTypeAny>(schema: T) =>
  schema.refine(value => {
    const query = value as { from?: Date; to?: Date }
    return !query.from || !query.to || query.from <= query.to
  }, 'from must not be after to')

export const caseAuditQuerySchema = ordered(z.strictObject(base))
export const adminAuditQuerySchema = ordered(z.strictObject({
  ...base,
  recordType: z.enum(['staff', 'security']).optional(),
}))
