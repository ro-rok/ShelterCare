import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { reminderCounts } from '@/lib/services/reminders'

// Reports what is due and sends nothing. Messaging reporters needs consent and delivery
// tracking, which belong to the notification redesign.
export const POST = route('cron', async () => {
  return NextResponse.json({ ...(await reminderCounts()), sent: 0, dryRun: true })
})
