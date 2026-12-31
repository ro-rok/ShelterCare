import { NextResponse } from 'next/server'
import { readBody, route } from '@/lib/api/route'
import { notificationJobActionSchema } from '@/lib/api/validation'
import { requeueNotificationJob } from '@/lib/services/notificationJobs'

export const POST = route<'notification:manage', { id: string }>('notification:manage', async ({ req, params, actor, requestId }) => {
  const { reason } = await readBody(req, notificationJobActionSchema)
  return NextResponse.json({ job: await requeueNotificationJob(actor, params.id, reason, requestId) })
})
