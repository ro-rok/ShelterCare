import { z } from 'zod'
import { newPasswordSchema } from '../security/password'
import { emailSchema } from './validation'

// is_admin is not accepted: administrators are created only by scripts/create-admin.mjs.
export const createStaffSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: newPasswordSchema,
  designation: z.enum(['doctor', 'paravet']),
})

const userId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier')

export const resetPasswordSchema = z.strictObject({ userId, newPassword: newPasswordSchema })

export const staffAccessSchema = z.strictObject({
  disabled: z.boolean(),
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500),
})

export const staffNotificationSchema = z.strictObject({
  enabled: z.boolean(),
  destination: z.union([z.null(), z.string().trim().regex(/^\+?[0-9][0-9 -]{5,30}$/, 'Invalid notification destination')]).optional(),
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500),
})
