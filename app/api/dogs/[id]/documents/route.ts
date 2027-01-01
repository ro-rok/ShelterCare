import { NextResponse } from 'next/server'
import { invalid } from '@/lib/api/errors'
import { objectId, route } from '@/lib/api/route'
import { idempotencyKeySchema } from '@/lib/api/validation'
import { readSecureDocumentUpload } from '@/lib/documents/validation'
import { consumeUploadRate, uploadDocument } from '@/lib/services/documents'

export const POST = route<'media:upload', { id: string }>('media:upload', async ({ req, params, actor, requestId }) => {
  const recordId = objectId(params.id)
  const key = idempotencyKeySchema.safeParse(req.headers.get('idempotency-key'))
  if (!key.success) throw invalid('An Idempotency-Key header of 16-100 characters is required')
  await consumeUploadRate(actor.id)
  const upload = await readSecureDocumentUpload(req)
  if (upload.fields.recordId && upload.fields.recordId !== recordId) throw invalid('recordId does not match the case in the URL')
  const result = await uploadDocument(actor, upload, {
    idempotencyKey: key.data,
    field: upload.fields.field,
    recordId,
  }, requestId)
  const response = NextResponse.json(result, { status: result.replayed ? 200 : 201 })
  if (result.replayed) response.headers.set('Idempotent-Replay', 'true')
  return response
})
