import { randomUUID, timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import mongoose from 'mongoose'
import { z, ZodError } from 'zod'
import { can, type Permission } from '../domain/policy'
import { assertSameOrigin } from '../security/csrf'
import { resolveActor, type Actor } from '../security/session'
import { connectDB } from '../db'
import { ApiError, forbidden, invalid, unauthorized, unavailable } from './errors'

/**
 * Every exported handler under app/api is built with `route`, so access is denied
 * unless the handler names who may call it. A test enforces this.
 *
 *   public    no identity (sign in, sign out)
 *   optional  identity if there is one
 *   cron      shared scheduler secret instead of a session
 *   <permission>  signed-in user holding that permission
 */
export type Access = 'public' | 'optional' | 'cron' | Permission

type ActorFor<A extends Access> = A extends Permission ? Actor : Actor | null

export interface Context<A extends Access, P> {
  req: NextRequest
  params: P
  actor: ActorFor<A>
  requestId: string
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const MAX_JSON_BYTES = 64 * 1024

export function route<A extends Access, P = Record<string, never>>(
  access: A,
  handler: (context: Context<A, P>) => Promise<NextResponse>,
) {
  const wrapped = async (req: NextRequest, segment: { params: Promise<P> }): Promise<NextResponse> => {
    const requestId = randomUUID()
    let response: NextResponse
    try {
      if (!SAFE_METHODS.has(req.method) && access !== 'cron') assertSameOrigin(req)

      let actor: Actor | null = null
      if (access === 'cron') assertCronSecret(req)
      else if (access === 'optional') actor = await resolveActor(req)
      else if (access !== 'public') {
        actor = await resolveActor(req)
        if (!actor) throw unauthorized()
        if (!can(actor, access as Permission)) throw forbidden()
      }
      if (access === 'public' || access === 'cron') await connectDB()

      const params = ((await segment?.params) ?? {}) as P
      response = await handler({ req, params, actor: actor as ActorFor<A>, requestId })
    } catch (error) {
      response = toResponse(error, requestId)
    }
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('X-Request-Id', requestId)
    return response
  }
  return Object.assign(wrapped, { access })
}

function assertCronSecret(req: NextRequest): void {
  const expected = process.env.CRON_SECRET
  if (!expected || expected.length < 16 || new Set(expected).size < 8 || /^(dev|test|change|replace|your|example)([-_ ]|$)/i.test(expected)) {
    throw unavailable('NOT_CONFIGURED', 'Scheduled jobs are not configured')
  }
  const bearer = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/)?.[1]
  const given = Buffer.from(req.headers.get('x-cron-secret') ?? bearer ?? '')
  const wanted = Buffer.from(expected)
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw unauthorized()
}

function toResponse(error: unknown, requestId: string): NextResponse {
  if (error instanceof ApiError) {
    const res = NextResponse.json({ message: error.message, code: error.code, ...error.details }, { status: error.status })
    if (typeof error.details?.retryAfter === 'number') res.headers.set('Retry-After', String(error.details.retryAfter))
    return res
  }
  if (error instanceof ZodError) {
    const issues = error.issues.slice(0, 10).map(issue => ({ field: issue.path.join('.'), problem: issue.message }))
    const first = issues[0]
    const message = first ? `${first.field ? `${first.field}: ` : ''}${first.problem}` : 'Invalid request'
    return NextResponse.json({ message, code: 'VALIDATION', issues }, { status: 400 })
  }
  if (error instanceof mongoose.Error.CastError || error instanceof mongoose.Error.ValidationError) {
    return NextResponse.json({ message: 'Invalid value', code: 'VALIDATION' }, { status: 400 })
  }
  // Log the class and code only: driver messages can echo record contents.
  const { name, code } = (error ?? {}) as { name?: string; code?: unknown }
  console.error(`[${requestId}] unhandled error`, name, code ?? '')
  return NextResponse.json({ message: 'Something went wrong', code: 'INTERNAL', requestId }, { status: 500 })
}

/** Reads a size-bounded JSON body and validates it. */
export async function readBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.output<S>> {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json')
  }
  if (Number(req.headers.get('content-length') ?? 0) > MAX_JSON_BYTES) {
    throw new ApiError(413, 'TOO_LARGE', 'Request is too large')
  }
  const text = await req.text()
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new ApiError(413, 'TOO_LARGE', 'Request is too large')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw invalid('Request body is not valid JSON')
  }
  return schema.parse(json)
}

export function objectId(value: string): string {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw invalid('Invalid identifier')
  return value.toLowerCase()
}
