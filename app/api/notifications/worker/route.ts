import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { runNotificationWorker } from '@/lib/services/notificationJobs'

const execute = async () => NextResponse.json(await runNotificationWorker({ limit: 20 }))

// Vercel cron/schedule invocations use GET while authenticated local invocations commonly use POST.
export const GET = route('cron', execute)
export const POST = route('cron', execute)
