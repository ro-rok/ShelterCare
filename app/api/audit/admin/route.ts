import { NextResponse } from 'next/server'
import { adminAuditQuerySchema } from '@/lib/api/auditValidation'
import { route } from '@/lib/api/route'
import { adminAuditHistory } from '@/lib/services/auditHistory'

export const GET = route('audit:admin', async ({ req }) => {
  const given = Object.fromEntries([...req.nextUrl.searchParams].filter(([, value]) => value !== ''))
  return NextResponse.json(await adminAuditHistory(adminAuditQuerySchema.parse(given)))
})
