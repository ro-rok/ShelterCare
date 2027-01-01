import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { deceasedSchema } from '@/lib/api/validation'
import { markDeceased } from '@/lib/services/cases'

export const POST = route<'case:close', { id: string }>('case:close', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, deceasedSchema)
  return NextResponse.json(await markDeceased(actor, objectId(params.id), input, requestId))
})
