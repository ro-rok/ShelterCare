import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import Dog from '@/models/Dog'
import { buildReminderMessage } from '@/utils/notifications'

// This route is intended to be triggered by Vercel cron
export async function POST(req: NextRequest) {
  const token = req.headers.get('x-cron-secret')
  if (!process.env.CRON_SECRET || token !== process.env.CRON_SECRET) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  }
  await connectDB()

  const severeCases = await Dog.find({ severity: 'High' })
  const pendingBlood = await Dog.find({ 'bloodTest.required': true, $or: [ { 'bloodTest.reports': { $size: 0 } }, { 'bloodTest.reports': { $exists: false } } ] })

  const messages: { to?: string, message: string }[] = []
  for (const d of severeCases) {
    messages.push({ to: d.reporter?.contact, message: buildReminderMessage(d) })
  }
  for (const d of pendingBlood) {
    messages.push({ to: d.reporter?.contact, message: buildReminderMessage(d) + ' (Blood test follow-up)' })
  }

  // Forward to /api/notify (WhatsApp Cloud API) if numbers exist
  const sent: unknown[] = []
  for (const m of messages) {
    if (!m.to) continue
    try {
      const r = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || ''}/api/notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: m.to, message: m.message })
      })
      sent.push(await r.json())
    } catch {}
  }

  return NextResponse.json({ severe: severeCases.length, pendingBlood: pendingBlood.length, sent: sent.length })
}


