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

export function setSessionCookie(token: string) {
  const isProd = process.env.NODE_ENV === 'production'
  cookies().set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
}

export function clearSessionCookie() {
  cookies().set(COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV==='production', path: '/', maxAge: 0 })
}

export function getSessionUser(): JwtUser | null {
  const token = cookies().get(COOKIE_NAME)?.value
  if (!token) return null
  return verifyJwt(token)
}


