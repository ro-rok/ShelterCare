import { NextResponse } from 'next/server'
import { invalid } from '@/lib/api/errors'
import { readBody, route } from '@/lib/api/route'
import { createCaseSchema, idempotencyKeySchema, listQuerySchema } from '@/lib/api/validation'
import { admitCase } from '@/lib/services/cases'
import { listCases } from '@/lib/services/queries'

export const GET = route('case:read', async ({ req }) => {
  const given = Object.fromEntries([...req.nextUrl.searchParams].filter(([, value]) => value !== ''))
  return NextResponse.json(await listCases(listQuerySchema.parse(given)))
})

export const POST = route('case:admit', async ({ req, actor, requestId }) => {
  const input = await readBody(req, createCaseSchema)
  const key = idempotencyKeySchema.safeParse(req.headers.get('idempotency-key'))
  if (!key.success) throw invalid('An Idempotency-Key header of 16-100 characters is required')
  const outcome = await admitCase(actor, input, key.data, requestId)
  const response = NextResponse.json(outcome.record, { status: outcome.replayed ? 200 : 201 })
  if (outcome.replayed) response.headers.set('Idempotent-Replay', 'true')
  return response
})
