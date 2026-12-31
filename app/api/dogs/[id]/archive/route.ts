import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { archiveSchema } from '@/lib/api/validation'
import { archiveCase } from '@/lib/services/cases'

export const POST = route<'case:archive', { id: string }>('case:archive', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, archiveSchema)
  return NextResponse.json(await archiveCase(actor, objectId(params.id), input, requestId))
})
