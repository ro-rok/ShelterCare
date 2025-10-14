import jwt from 'jsonwebtoken'
import { cookies } from 'next/headers'

export interface JwtUser {
  _id: string
  name: string
  email: string
  designation: 'doctor' | 'paravet'
  is_admin: boolean
}

const COOKIE_NAME = 'sc_session'

export function signJwt(user: JwtUser): string {
  const secret = process.env.JWT_SECRET || 'devsecret'
  return jwt.sign(user, secret, { expiresIn: '7d' })
}

export function verifyJwt(token: string): JwtUser | null {
  try {
    const secret = process.env.JWT_SECRET || 'devsecret'
    return jwt.verify(token, secret) as JwtUser
  } catch {
    return null
  }
}

export async function setSessionCookie(token: string) {
  const isProd = process.env.NODE_ENV === 'production'
  const cookieStore = await cookies()
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
}

export async function clearSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.set(COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV==='production', path: '/', maxAge: 0 })
}

export async function getSessionUser(): Promise<JwtUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value
  if (!token) return null
  return verifyJwt(token)
}