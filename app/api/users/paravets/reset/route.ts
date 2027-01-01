import { NextResponse } from 'next/server'
import { readBody, route } from '@/lib/api/route'
import { resetPasswordSchema } from '@/lib/api/staffValidation'
import { resetPassword } from '@/lib/services/staff'

export const POST = route('staff:manage', async ({ req, actor, requestId }) => {
  const input = await readBody(req, resetPasswordSchema)
  await resetPassword(actor, input, requestId)
  return NextResponse.json({ message: 'Password reset. Existing sessions for this account were signed out.' })
})
