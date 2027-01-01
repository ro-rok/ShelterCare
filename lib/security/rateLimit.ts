import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import LoginAttempt from '@/models/LoginAttempt'
import { ApiError } from '../api/errors'

const WINDOW_MS = 15 * 60 * 1000
const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32)

/** Vercel sets x-real-ip itself. Behind another proxy, make sure it overwrites these headers. */
export function clientAddress(req: NextRequest): string {
  return req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
}

function buckets(email: string, address: string) {
  return [
    { key: `pair:${digest(`${email}|${address}`)}`, limit: 5 },
    { key: `email:${digest(email)}`, limit: 20 },
    { key: `ip:${digest(address)}`, limit: 30 },
  ]
}

async function increment(key: string, now: Date) {
  const run = () =>
    LoginAttempt.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + WINDOW_MS) } },
      { upsert: true, returnDocument: 'after' },
    ).lean()
  try {
    return await run()
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
    return run() // lost an upsert race; the document exists now
  }
}

/** Counts the attempt before the password is checked, so parallel guesses cannot slip through. */
export async function consumeLoginAttempt(email: string, address: string): Promise<void> {
  const now = new Date()
  for (const { key, limit } of buckets(email, address)) {
    await LoginAttempt.deleteOne({ _id: key, expiresAt: { $lte: now } }) // TTL cleanup is only periodic
    const entry = await increment(key, now)
    if (entry && entry.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((entry.expiresAt.getTime() - now.getTime()) / 1000))
      throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again later.', { retryAfter })
    }
  }
}

export async function clearLoginAttempts(email: string, address: string): Promise<void> {
  const keys = buckets(email, address).filter(bucket => !bucket.key.startsWith('ip:')).map(bucket => bucket.key)
  await LoginAttempt.deleteMany({ _id: { $in: keys } })
}
