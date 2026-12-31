import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { reopenSchema } from '@/lib/api/validation'
import { reopenCase } from '@/lib/services/cases'

export const POST = route<'case:reopen', { id: string }>('case:reopen', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, reopenSchema)
  return NextResponse.json(await reopenCase(actor, objectId(params.id), input, requestId))
})
