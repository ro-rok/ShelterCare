import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { staffNotificationSchema } from '@/lib/api/staffValidation'
import { setStaffNotification } from '@/lib/services/staff'

export const POST = route<'staff:manage', { id: string }>('staff:manage', async ({ req, params, actor, requestId }) => {
  await setStaffNotification(actor, objectId(params.id), await readBody(req, staffNotificationSchema), requestId)
  return NextResponse.json({ success: true })
})
