import { NextResponse } from 'next/server'
import AuditEvent from '@/models/AuditEvent'
import Session from '@/models/Session'
import User from '@/models/User'
import { route } from '@/lib/api/route'
import { clearSessionCookie, readSessionToken } from '@/lib/security/session'
import { inTransaction } from '@/lib/services/transaction'

export const POST = route('public', async ({ req, requestId }) => {
  const claims = readSessionToken(req)
  if (claims) {
    await inTransaction(async session => {
      const deleted = await Session.deleteOne({ _id: claims.sessionId }, { session })
      if (deleted.deletedCount !== 1) return
      const user = await User.findById(claims.userId).session(session).lean()
      if (!user) return
      await AuditEvent.create([{
        recordType: 'security',
        recordId: claims.userId,
        operation: 'security.logout',
        actor: {
          userId: claims.userId,
          name: user.name,
          role: user.designation === 'doctor' && user.is_admin ? 'admin-doctor' : user.designation,
        },
        requestId,
      }], { session })
    })
  }
  const res = NextResponse.json({ success: true })
  clearSessionCookie(res)
  return res
})
