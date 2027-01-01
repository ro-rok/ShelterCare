import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { staffAccessSchema } from '@/lib/api/staffValidation'
import { setStaffAccess } from '@/lib/services/staff'

export const POST = route<'staff:manage', { id: string }>('staff:manage', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, staffAccessSchema)
  await setStaffAccess(actor, objectId(params.id), input, requestId)
  return NextResponse.json({ success: true })
})
