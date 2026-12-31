import { NextResponse } from 'next/server'
import { caseAuditQuerySchema } from '@/lib/api/auditValidation'
import { objectId, route } from '@/lib/api/route'
import { caseAuditHistory } from '@/lib/services/auditHistory'

export const GET = route<'audit:case', { id: string }>('audit:case', async ({ req, params }) => {
  const given = Object.fromEntries([...req.nextUrl.searchParams].filter(([, value]) => value !== ''))
  return NextResponse.json(await caseAuditHistory(objectId(params.id), caseAuditQuerySchema.parse(given)))
})
