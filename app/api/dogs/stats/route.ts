import { NextResponse } from 'next/server'
import { z } from 'zod'
import { route } from '@/lib/api/route'
import { caseStats } from '@/lib/services/queries'

const caseType = z.enum(['abc', 'ipd-opd']).optional()

export const GET = route('case:read', async ({ req }) => {
  return NextResponse.json(await caseStats(caseType.parse(req.nextUrl.searchParams.get('caseType') || undefined)))
})
