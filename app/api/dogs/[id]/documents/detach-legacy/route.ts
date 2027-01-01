import { NextResponse } from 'next/server'
import { objectId, readBody, route } from '@/lib/api/route'
import { legacyDetachDocumentSchema } from '@/lib/api/validation'
import { detachLegacyDocument } from '@/lib/services/documents'

export const POST = route<'document:detach', { id: string }>('document:detach', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, legacyDetachDocumentSchema)
  return NextResponse.json(await detachLegacyDocument(actor, objectId(params.id), input, requestId))
})
