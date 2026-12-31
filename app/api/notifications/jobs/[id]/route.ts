import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { notificationJobDetail } from '@/lib/services/notificationJobs'

export const GET = route<'notification:manage', { id: string }>('notification:manage', async ({ params }) => {
  return NextResponse.json({ job: await notificationJobDetail(params.id) })
})
