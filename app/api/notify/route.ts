import { NextResponse } from 'next/server'
import { invalid } from '@/lib/api/errors'
import { readBody, route } from '@/lib/api/route'
import { idempotencyKeySchema, manualNotificationSchema } from '@/lib/api/validation'
import { enqueueManualNotifications } from '@/lib/services/notificationJobs'

// Recipients are server-resolved administrator accounts. Real delivery is deliberately absent in Stage 3.
export const POST = route('notification:send', async ({ req, actor }) => {
  const { message, simulatedOutcome } = await readBody(req, manualNotificationSchema)
  if (simulatedOutcome && process.env.NODE_ENV === 'production') throw invalid('Provider simulations are not available in production')
  const key = idempotencyKeySchema.safeParse(req.headers.get('idempotency-key'))
  if (!key.success) throw invalid('A valid Idempotency-Key header is required')
  return NextResponse.json({ queued: true, jobs: await enqueueManualNotifications(actor, message, key.data, simulatedOutcome) }, { status: 202 })
})
