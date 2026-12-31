import type { NextRequest } from 'next/server'
import { ApiError } from '../api/errors'

const rejected = () => new ApiError(403, 'CSRF', 'Request origin could not be verified')

/**
 * Cross-site request forgery check for state-changing requests, on top of the
 * SameSite=Lax session cookie. The Origin header must match APP_ORIGIN when set
 * (comma-separated list), otherwise the request's own Host.
 */
export function assertSameOrigin(req: NextRequest): void {
  const fetchSite = req.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') throw rejected()

  const origin = req.headers.get('origin')
  if (!origin) {
    if (fetchSite === 'same-origin') return
    throw rejected()
  }

  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    throw rejected()
  }

  const allowed = process.env.APP_ORIGIN?.split(',').map(value => value.trim()).filter(Boolean)
  if (allowed?.length) {
    if (!allowed.includes(parsed.origin)) throw rejected()
    return
  }
  if (parsed.host !== req.headers.get('host')) throw rejected()
}
