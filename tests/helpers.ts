import { randomBytes } from 'node:crypto'
import { NextRequest, type NextResponse } from 'next/server'
import AuditEvent from '@/models/AuditEvent'
import Dog from '@/models/Dog'
import User from '@/models/User'
import { connectDB } from '@/lib/db'
import { createSession, SESSION_COOKIE } from '@/lib/security/session'
import { ensureIndexes } from '@/lib/services/transaction'

export const ORIGIN = 'http://localhost'

export type Role = 'admin' | 'doctor' | 'paravet'

export interface TestUser {
  id: string
  name: string
  email: string
  password: string
  token: string
}

export async function database() {
  await connectDB()
  await ensureIndexes()
}

export async function makeUser(role: Role): Promise<TestUser> {
  await database()
  const tag = randomBytes(4).toString('hex')
  const password = randomBytes(12).toString('base64url')
  const user = await User.create({
    name: `Synthetic ${role} ${tag}`,
    email: `${role}-${tag}@example.test`,
    password,
    designation: role === 'paravet' ? 'paravet' : 'doctor',
    is_admin: role === 'admin',
  })
  return { id: String(user._id), name: user.name, email: user.email, password, token: await createSession(user) }
}

export async function team() {
  const [admin, doctor, paravet] = await Promise.all([makeUser('admin'), makeUser('doctor'), makeUser('paravet')])
  return { admin, doctor, paravet }
}

interface CallOptions {
  as?: TestUser | string
  body?: unknown
  raw?: BodyInit
  headers?: Record<string, string | undefined>
  params?: Record<string, string>
  query?: string
  method?: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Handler = ((req: NextRequest, segment: any) => Promise<NextResponse>) & { access?: string }

/** Invokes a real route handler in-process, as a same-origin browser request would. */
export async function call(handler: Handler, options: CallOptions = {}) {
  const method = options.method ?? (options.body !== undefined || options.raw ? 'POST' : 'GET')
  const token = typeof options.as === 'string' ? options.as : options.as?.token
  const merged: Record<string, string | undefined> = {
    host: 'localhost',
    origin: ORIGIN,
    cookie: token ? `${SESSION_COOKIE}=${token}` : undefined,
    'content-type': options.body !== undefined ? 'application/json' : undefined,
    ...options.headers,
  }
  const headers = Object.fromEntries(Object.entries(merged).filter((entry): entry is [string, string] => entry[1] !== undefined))
  const req = new NextRequest(`${ORIGIN}/api/test${options.query ?? ''}`, {
    method,
    headers,
    body: options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  })
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json: any = await res.json().catch(() => null)
  return { status: res.status, json, res }
}

export const auditFor = async (recordId: string) => AuditEvent.find({ recordId }).sort({ at: 1, _id: 1 }).lean()

export const stored = async (id: string) => (await Dog.collection.findOne({ _id: new Dog.base.Types.ObjectId(id) }))!
