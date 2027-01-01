import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { runNotificationWorker, scheduleOperationalReminders } from '@/lib/services/notificationJobs'

const execute = async () => {
  const scheduled = await scheduleOperationalReminders()
  const run = await runNotificationWorker({ limit: 20 })
  return NextResponse.json({ scheduled, run, provider: 'simulated', realDelivery: false })
}

export const GET = route('cron', execute)
export const POST = route('cron', execute)
