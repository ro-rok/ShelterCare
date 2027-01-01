import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { documentMetadataFor } from '@/lib/services/documents'

export const GET = route<'document:read', { documentId: string }>('document:read', async ({ params, actor }) =>
  NextResponse.json({ document: await documentMetadataFor(actor, params.documentId) }))
