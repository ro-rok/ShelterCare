import { unavailable } from './api/errors'

const PLACEHOLDER = /^(dev|test|change|replace|your|example)[-_ ]?/i

/** Session signing secret. There is deliberately no fallback value. */
export function getSessionSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 32 || new Set(secret).size < 10 || PLACEHOLDER.test(secret)) {
    console.error('JWT_SECRET is missing or unsafe: set at least 32 random characters')
    throw unavailable('NOT_CONFIGURED', 'The server is not configured')
  }
  return secret
}

/**
 * Key for notification-recipient fingerprinting, independent of the session secret so
 * rotating JWT_SECRET does not strand queued notifications. Falls back to the session
 * secret when unset so pre-existing deployments keep working; fingerprints are verified
 * against every configured key, so adopting the dedicated key never invalidates jobs
 * already queued. Optional in Stage 4, recommended for production.
 */
export function getNotificationSecrets(): string[] {
  const dedicated = process.env.NOTIFY_FINGERPRINT_SECRET
  const session = getSessionSecret()
  if (!dedicated) return [session]
  if (dedicated.length < 32 || new Set(dedicated).size < 10 || PLACEHOLDER.test(dedicated)) {
    console.error('NOTIFY_FINGERPRINT_SECRET is unsafe: set at least 32 random characters or remove it')
    throw unavailable('NOT_CONFIGURED', 'The server is not configured')
  }
  return [dedicated, session]
}
