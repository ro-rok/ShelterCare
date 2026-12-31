import { NextResponse } from 'next/server'
import AuditEvent from '@/models/AuditEvent'
import User from '@/models/User'
import { ApiError } from '@/lib/api/errors'
import { readBody, route } from '@/lib/api/route'
import { loginSchema } from '@/lib/api/validation'
import { verifyPassword } from '@/lib/security/password'
import { clearLoginAttempts, clientAddress, consumeLoginAttempt } from '@/lib/security/rateLimit'
import { createSession, setSessionCookie } from '@/lib/security/session'
import { inTransaction } from '@/lib/services/transaction'

export const POST = route('public', async ({ req, requestId }) => {
  const { email, password } = await readBody(req, loginSchema)
  const address = clientAddress(req)
  await consumeLoginAttempt(email, address)

  const user = await User.findOne({ email }).select('+password').lean()
  const matched = await verifyPassword(password, user?.password)
  if (!user || !matched || user.disabledAt) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
  }
  await clearLoginAttempts(email, address)

  const { name, designation, is_admin } = user
  const token = await inTransaction(async session => {
    const signed = await createSession(user, session)
    await AuditEvent.create([{
      recordType: 'security',
      recordId: String(user._id),
      operation: 'security.login',
      actor: { userId: String(user._id), name, role: is_admin ? 'admin-doctor' : designation },
      requestId,
    }], { session })
    return signed
  })
  const res = NextResponse.json({ user: { _id: String(user._id), name, email: user.email, designation, is_admin } })
  setSessionCookie(res, token)
  return res
})
