import type { ClientSession } from 'mongoose'
import type { z } from 'zod'
import Session from '@/models/Session'
import User from '@/models/User'
import { conflict, notFound, unauthorized } from '../api/errors'
import type { createStaffSchema, resetPasswordSchema, staffAccessSchema, staffNotificationSchema } from '../api/staffValidation'
import { hashPassword } from '../security/password'
import type { Actor } from '../security/session'
import { recordAudit } from './audit'
import { inTransaction } from './transaction'

export const publicStaff = (user: {
  _id: unknown; name: string; email: string; designation: string; is_admin: boolean
  disabledAt?: Date | null; createdAt?: Date; notificationDestination?: string | null; notificationsEnabled?: boolean
}) => ({
  _id: String(user._id),
  name: user.name,
  email: user.email,
  designation: user.designation,
  is_admin: user.is_admin,
  disabled: Boolean(user.disabledAt),
  notificationsEnabled: user.notificationsEnabled !== false,
  notificationDestinationConfigured: Boolean(user.notificationDestination),
  createdAt: user.createdAt,
})

/**
 * Writing the administrator's own document makes two administrators revoking each
 * other at once conflict, so they cannot both lose access.
 */
async function assertStillAdmin(session: ClientSession, actor: Actor) {
  const result = await User.updateOne(
    { _id: actor.id, is_admin: true, disabledAt: null },
    { $currentDate: { updatedAt: true } },
    { session, timestamps: false },
  )
  if (result.matchedCount !== 1) throw unauthorized()
}

export async function createStaff(actor: Actor, input: z.output<typeof createStaffSchema>, requestId: string) {
  const taken = () => conflict('EMAIL_TAKEN', 'Email already registered')
  try {
    return await inTransaction(async session => {
      await assertStillAdmin(session, actor)
      if (await User.exists({ email: input.email }).session(session)) throw taken()
      const [user] = await User.create([{ ...input, is_admin: false }], { session })
      await recordAudit(session, actor, requestId, [{
        recordType: 'staff', recordId: String(user._id), operation: 'staff.create',
        changes: { designation: input.designation },
      }])
      return publicStaff(user)
    })
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw taken()
    throw error
  }
}

/** Replaces the password and ends every session of that account. */
export async function resetPassword(actor: Actor, input: z.output<typeof resetPasswordSchema>, requestId: string) {
  const password = await hashPassword(input.newPassword)
  await inTransaction(async session => {
    await assertStillAdmin(session, actor)
    const result = await User.updateOne({ _id: input.userId }, { $set: { password }, $inc: { authVersion: 1 } }, { session })
    if (result.matchedCount !== 1) throw notFound('Account')
    await Session.deleteMany({ userId: input.userId }, { session })
    await recordAudit(session, actor, requestId, [{ recordType: 'staff', recordId: input.userId, operation: 'staff.reset-password' }])
  })
}

export async function setStaffAccess(
  actor: Actor,
  userId: string,
  input: z.output<typeof staffAccessSchema>,
  requestId: string,
) {
  if (userId === actor.id && input.disabled) throw conflict('SELF_REVOKE', 'You cannot revoke your own access')
  await inTransaction(async session => {
    await assertStillAdmin(session, actor)
    const result = await User.updateOne(
      { _id: userId },
      { $set: { disabledAt: input.disabled ? new Date() : null }, $inc: { authVersion: 1 } },
      { session },
    )
    if (result.matchedCount !== 1) throw notFound('Account')
    await Session.deleteMany({ userId }, { session })
    await recordAudit(session, actor, requestId, [{
      recordType: 'staff', recordId: userId, operation: input.disabled ? 'staff.revoke' : 'staff.restore',
      reason: input.reason,
    }])
  })
}

/** Configures notification eligibility without exposing or auditing the destination itself. */
export async function setStaffNotification(
  actor: Actor,
  userId: string,
  input: z.output<typeof staffNotificationSchema>,
  requestId: string,
) {
  await inTransaction(async session => {
    await assertStillAdmin(session, actor)
    const update: Record<string, unknown> = { notificationsEnabled: input.enabled }
    if (input.destination !== undefined) update.notificationDestination = input.destination ?? null
    const result = await User.updateOne({ _id: userId }, { $set: update }, { session, runValidators: true })
    if (result.matchedCount !== 1) throw notFound('Account')
    await recordAudit(session, actor, requestId, [{
      recordType: 'staff', recordId: userId, operation: 'staff.notification-settings', reason: input.reason,
      changes: { notificationsEnabled: input.enabled, destinationConfigured: input.destination === undefined ? 'unchanged' : Boolean(input.destination) },
    }])
  })
}

export async function listStaff(includeDoctors: boolean) {
  const users = await User.find(includeDoctors ? {} : { designation: 'paravet' }).select('name email designation is_admin disabledAt notificationDestination notificationsEnabled createdAt').sort({ name: 1 }).lean()
  return users.map(publicStaff)
}
