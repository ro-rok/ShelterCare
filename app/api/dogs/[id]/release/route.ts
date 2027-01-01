import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { releaseSchema } from '@/lib/api/validation'
import { releaseCase } from '@/lib/services/cases'

export const POST = route<'case:close', { id: string }>('case:close', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, releaseSchema)
  return NextResponse.json(await releaseCase(actor, objectId(params.id), input, requestId))
})
