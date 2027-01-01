import { route } from '@/lib/api/route'
import { ApiError } from '@/lib/api/errors'

export const POST = route('media:upload', async () => {
  throw new ApiError(410, 'UPLOAD_ENDPOINT_REMOVED', 'Use POST /api/documents with a document field')
})
