import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import type { ClientSession } from 'mongoose'
import type { NextRequest, NextResponse } from 'next/server'
import Session from '@/models/Session'
import User from '@/models/User'
import { connectDB } from '../db'
import { getSessionSecret } from '../env'
import type { Designation } from '../domain/policy'

export const SESSION_COOKIE = 'sc_session'
export const SESSION_SECONDS = 60 * 60 * 24 * 7
const TOKEN_OPTIONS = { issuer: 'sheltercare', audience: 'sheltercare-staff' } as const

/** The signed-in user as the database knows them now, not as the token describes them. */
export interface Actor {
  id: string
  name: string
  email: string
  designation: Designation
  isAdmin: boolean
  sessionId: string
}

export async function createSession(user: { _id: unknown; authVersion?: number }, session?: ClientSession): Promise<string> {
  const secret = getSessionSecret()
  const sessionId = randomUUID()
  const record = {
    _id: sessionId,
    userId: String(user._id),
    authVersion: user.authVersion ?? 0,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  }
  if (session) await Session.create([record], { session })
  else await Session.create(record)
  return jwt.sign({ sid: sessionId }, secret, {
    ...TOKEN_OPTIONS,
    algorithm: 'HS256',
    subject: String(user._id),
    expiresIn: SESSION_SECONDS,
  })
}

export function readSessionToken(req: NextRequest): { sessionId: string; userId: string } | null {
  const token = req.cookies.get(SESSION_COOKIE)?.value
  if (!token) return null
  const secret = getSessionSecret()
  try {
    const payload = jwt.verify(token, secret, { ...TOKEN_OPTIONS, algorithms: ['HS256'] })
    if (typeof payload === 'string' || typeof payload.sid !== 'string' || !payload.sub || !payload.exp) return null
    return { sessionId: payload.sid, userId: payload.sub }
  } catch {
    return null
  }
}

/** Null unless signature, expiry, stored session and current account state all agree. */
export async function resolveActor(req: NextRequest): Promise<Actor | null> {
  const claims = readSessionToken(req)
  if (!claims || !/^[a-f0-9]{24}$/i.test(claims.userId)) return null
  await connectDB()

  const [session, user] = await Promise.all([
    Session.findById(claims.sessionId).lean(),
    User.findById(claims.userId).lean(),
  ])
  if (!session || !user || user.disabledAt) return null
  if (session.userId !== claims.userId || session.expiresAt.getTime() <= Date.now()) return null
  if (session.authVersion !== (user.authVersion ?? 0)) return null

  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    designation: user.designation,
    isAdmin: user.designation === 'doctor' && user.is_admin === true,
    sessionId: claims.sessionId,
  }
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
})

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_SECONDS })
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 })
}
