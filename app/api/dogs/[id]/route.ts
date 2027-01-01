import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { updateCaseSchema } from '@/lib/api/validation'
import { updateCase } from '@/lib/services/cases'
import { loadCase, publicCase } from '@/lib/services/caseState'

export const GET = route<'case:read', { id: string }>('case:read', async ({ params }) => {
  return NextResponse.json(publicCase(await loadCase(objectId(params.id))))
})

// Ordinary edits only. Status, treatments and transfer links have their own commands,
// and records are archived rather than deleted.
export const PUT = route<'case:update', { id: string }>('case:update', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, updateCaseSchema)
  return NextResponse.json(await updateCase(actor, objectId(params.id), input, requestId))
})
