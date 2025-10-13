import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB, isMockMode } from '@/lib/db'
import { sendWhatsAppMessage, buildSeverityReminder, buildBloodTestReminder } from '@/utils/notifications'
import { mockApi } from '@/lib/mockData'

export async function POST(req: NextRequest) {
  const auth = req.headers.get('x-cron-secret')
  if (process.env.CRON_SECRET && auth !== process.env.CRON_SECRET) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  }

  const target = (await req.json().catch(()=>({})))?.to || process.env.NOTIFY_TO || ''
  if (!target) return NextResponse.json({ message: 'Missing target number' }, { status: 400 })

  const messages: string[] = []

  if (isMockMode()) {
    const { items } = await mockApi.getDogs({ limit: 500, page: 1 })
    for (const d of items) {
      if (d.severity === 'High') messages.push(buildSeverityReminder(d))
      if (d.bloodTest?.required) {
        const last = d.bloodTest?.lastReportDate ? new Date(d.bloodTest.lastReportDate) : null
        const days = last ? Math.floor((Date.now() - last.getTime()) / 86400000) : 999
        if (days >= 3) messages.push(buildBloodTestReminder(d, days))
      }
    }
  } else {
    await connectDB()
    const dogs = await Dog.find({ status: { $ne: 'deceased' } }).limit(1000)
    for (const d of dogs) {
      if (d.severity === 'High') messages.push(buildSeverityReminder(d))
      if (d.bloodTest?.required) {
        const last = d.bloodTest?.lastReportDate ? new Date(d.bloodTest.lastReportDate) : null
        const days = last ? Math.floor((Date.now() - last.getTime()) / 86400000) : 999
        if (days >= 3) messages.push(buildBloodTestReminder(d as any, days))
      }
    }
  }

  const results = [] as any[]
  for (const message of messages) {
    const r = await sendWhatsAppMessage(target, message)
    results.push(r)
  }
  return NextResponse.json({ sent: results.length, results })
}





