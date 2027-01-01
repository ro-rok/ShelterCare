import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { treatmentCorrectionSchema } from '@/lib/api/validation'
import { correctTreatment } from '@/lib/services/treatments'

export const POST = route<'case:correct', { id: string }>('case:correct', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, treatmentCorrectionSchema)
  return NextResponse.json({ success: true, ...(await correctTreatment(actor, objectId(params.id), input, requestId)) })
})
