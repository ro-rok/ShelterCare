/// <reference types="vite/client" />
import { beforeAll, describe, expect, it } from 'vitest'
import { call, team, type Handler, type TestUser } from '../helpers'

const modules = import.meta.glob<Record<string, Handler>>('../../app/api/**/route.ts', { eager: true })
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

const routes = Object.entries(modules).flatMap(([file, exports]) =>
  METHODS.filter(method => exports[method]).map(method => ({
    id: `${method} ${file.replace('../../app', '').replace('/route.ts', '')}`,
    method,
    handler: exports[method],
  })),
)

// The complete API surface and who may call it. Adding or changing a handler must change this.
const EXPECTED: Record<string, string> = {
  'POST /api/auth/login': 'public',
  'POST /api/auth/logout': 'public',
  'GET /api/auth/me': 'optional',
  'POST /api/auth/register': 'staff:manage',
  'GET /api/dogs': 'case:read',
  'POST /api/dogs': 'case:admit',
  'POST /api/documents': 'media:upload',
  'GET /api/documents/[documentId]': 'document:read',
  'GET /api/documents/[documentId]/content': 'document:read',
  'POST /api/documents/[documentId]/detach': 'document:detach',
  'GET /api/documents/reconcile': 'cron',
  'POST /api/documents/reconcile': 'cron',
  'POST /api/dogs/[id]/documents': 'media:upload',
  'POST /api/dogs/[id]/documents/detach-legacy': 'document:detach',
  'GET /api/dogs/[id]': 'case:read',
  'GET /api/dogs/[id]/audit': 'audit:case',
  'PUT /api/dogs/[id]': 'case:update',
  'GET /api/audit/admin': 'audit:admin',
  'POST /api/dogs/[id]/archive': 'case:archive',
  'POST /api/dogs/[id]/correct': 'case:correct',
  'POST /api/dogs/[id]/deceased': 'case:close',
  'POST /api/dogs/[id]/release': 'case:close',
  'POST /api/dogs/[id]/reopen': 'case:reopen',
  'POST /api/dogs/[id]/transfer-to-ipd': 'case:transfer',
  'POST /api/dogs/[id]/treatments': 'treatment:record',
  'POST /api/dogs/[id]/treatments/correct': 'case:correct',
  'GET /api/dogs/pending-treatments': 'case:read',
  'GET /api/dogs/stats': 'case:read',
  'POST /api/notify': 'notification:send',
  'GET /api/notify/run': 'cron',
  'POST /api/notify/run': 'cron',
  'GET /api/notifications/jobs': 'notification:manage',
  'GET /api/notifications/jobs/[id]': 'notification:manage',
  'POST /api/notifications/jobs/[id]/cancel': 'notification:manage',
  'POST /api/notifications/jobs/[id]/requeue': 'notification:manage',
  'GET /api/notifications/worker': 'cron',
  'POST /api/notifications/worker': 'cron',
  'POST /api/reminders': 'cron',
  'POST /api/upload': 'media:upload',
  'POST /api/upload/pdf': 'media:upload',
  'GET /api/users/paravets': 'staff:manage',
  'POST /api/users/paravets/reset': 'staff:manage',
  'POST /api/users/[id]/access': 'staff:manage',
  'POST /api/users/[id]/notification': 'staff:manage',
}

const DOCTOR_ONLY = ['case:correct', 'case:transfer', 'case:close', 'audit:case', 'document:detach']
const ADMIN_ONLY = ['case:archive', 'case:reopen', 'audit:admin', 'staff:manage', 'notification:send', 'notification:manage']

describe('every API handler', () => {
  let users: { admin: TestUser; doctor: TestUser; paravet: TestUser }
  beforeAll(async () => { users = await team() })

  const invoke = (route: (typeof routes)[number], as?: TestUser) =>
    call(route.handler, { as, method: route.method, params: { id: '0'.repeat(24) }, body: route.method === 'GET' ? undefined : {} })

  it('is exactly the documented surface, with the seed and delete handlers gone', () => {
    expect(Object.fromEntries(routes.map(r => [r.id, r.handler.access]))).toEqual(EXPECTED)
  })

  it.each(routes.filter(r => !['public', 'optional'].includes(r.handler.access!)))('$id refuses anonymous callers', async route => {
    expect((await invoke(route)).status).toBe(401)
  })

  it.each(routes.filter(r => [...DOCTOR_ONLY, ...ADMIN_ONLY].includes(r.handler.access!)))('$id refuses paravets', async route => {
    expect((await invoke(route, users.paravet)).status).toBe(403)
  })

  it.each(routes.filter(r => ADMIN_ONLY.includes(r.handler.access!)))('$id refuses non-admin doctors', async route => {
    expect((await invoke(route, users.doctor)).status).toBe(403)
  })
})
