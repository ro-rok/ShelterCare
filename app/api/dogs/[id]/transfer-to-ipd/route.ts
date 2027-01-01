import { NextResponse } from 'next/server'
import { invalid } from '@/lib/api/errors'
import { objectId, readBody, route } from '@/lib/api/route'
import { idempotencyKeySchema, transferSchema } from '@/lib/api/validation'
import { transferToIpd } from '@/lib/services/transfer'

export const POST = route<'case:transfer', { id: string }>('case:transfer', async ({ req, params, actor, requestId }) => {
  const key = idempotencyKeySchema.safeParse(req.headers.get('idempotency-key'))
  if (!key.success) throw invalid('An Idempotency-Key header of 16-100 characters is required')
  const input = await readBody(req, transferSchema)
  const result = await transferToIpd(actor, objectId(params.id), input, key.data, requestId)
  return NextResponse.json({ success: true, ...result })
})
