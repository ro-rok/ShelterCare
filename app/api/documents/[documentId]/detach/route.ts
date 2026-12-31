import { NextResponse } from 'next/server'
import { readBody, route } from '@/lib/api/route'
import { detachDocumentSchema } from '@/lib/api/validation'
import { detachDocument } from '@/lib/services/documents'

export const POST = route<'document:detach', { documentId: string }>('document:detach', async ({ req, params, actor, requestId }) => {
  const input = await readBody(req, detachDocumentSchema)
  const document = await detachDocument(actor, params.documentId, input, requestId)
  return NextResponse.json({ document })
})
