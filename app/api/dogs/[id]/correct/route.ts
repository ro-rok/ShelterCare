import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { correctCaseSchema } from '@/lib/api/validation'
import { correctCase } from '@/lib/services/cases'

export const POST = route<'case:correct', { id: string }>('case:correct', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, correctCaseSchema)
  return NextResponse.json(await correctCase(actor, objectId(params.id), input, requestId))
})
