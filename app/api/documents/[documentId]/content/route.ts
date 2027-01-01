import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { documentContentUrl } from '@/lib/services/documents'

export const GET = route<'document:read', { documentId: string }>('document:read', async ({ params, actor }) => {
  const url = await documentContentUrl(actor, params.documentId)
  const response = NextResponse.redirect(url, 307)
  response.headers.set('Cache-Control', 'private, no-store, max-age=0')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
})
