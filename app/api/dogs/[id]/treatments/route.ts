import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { treatmentSchema } from '@/lib/api/validation'
import { recordTreatment } from '@/lib/services/treatments'

export const POST = route<'treatment:record', { id: string }>('treatment:record', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, treatmentSchema)
  return NextResponse.json({ success: true, ...(await recordTreatment(actor, objectId(params.id), input, requestId)) })
})
