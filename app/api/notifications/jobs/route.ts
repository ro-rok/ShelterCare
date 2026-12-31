import { NextResponse } from 'next/server'
import { invalid } from '@/lib/api/errors'
import { route } from '@/lib/api/route'
import { listNotificationJobs } from '@/lib/services/notificationJobs'

const positiveInteger = (value: string | null, fallback: number, maximum: number) => {
  if (value === null) return fallback
  if (!/^\d+$/.test(value)) throw invalid('Pagination values must be positive integers')
  const parsed = Number(value)
  if (parsed < 1 || parsed > maximum) throw invalid(`Pagination values must be between 1 and ${maximum}`)
  return parsed
}

export const GET = route('notification:manage', async ({ req }) => {
  const url = new URL(req.url)
  for (const key of url.searchParams.keys()) {
    if (!['page', 'limit', 'status', 'type', 'caseId'].includes(key)) throw invalid(`Unknown notification-job query field: ${key}`)
  }
  const status = url.searchParams.get('status') ?? undefined
  const type = url.searchParams.get('type') ?? undefined
  const caseId = url.searchParams.get('caseId') ?? undefined
  if (status && !['pending', 'claimed', 'retryable', 'simulated', 'sent', 'failed', 'cancelled', 'uncertain'].includes(status)) throw invalid('Invalid notification status')
  if (type && !['operational-alert', 'manual-notification'].includes(type)) throw invalid('Invalid notification type')
  if (caseId && !/^[A-Za-z0-9-]{1,100}$/.test(caseId)) throw invalid('Invalid case identifier')
  return NextResponse.json(await listNotificationJobs({
    page: positiveInteger(url.searchParams.get('page'), 1, 10_000),
    limit: positiveInteger(url.searchParams.get('limit'), 20, 50),
    status,
    type,
    caseId,
  }))
})
