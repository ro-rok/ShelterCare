import { randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { afterEach, describe, expect, it } from 'vitest'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as logout } from '@/app/api/auth/logout/route'
import { GET as me } from '@/app/api/auth/me/route'
import { GET as listDogs, POST as admit } from '@/app/api/dogs/route'
import { GET as listStaff } from '@/app/api/users/paravets/route'
import LoginAttempt from '@/models/LoginAttempt'
import Session from '@/models/Session'
import User from '@/models/User'
import { SESSION_COOKIE } from '@/lib/security/session'
import { admissionKey } from '../fixtures'
import { call, makeUser } from '../helpers'

const signIn = (email: string, password: string, address = '203.0.113.1') =>
  call(login, { body: { email, password }, headers: { 'x-real-ip': address } })

describe('signing in', () => {
  afterEach(async () => { await LoginAttempt.deleteMany({}) })

  it('issues a locked-down cookie and returns no credential data', async () => {
    const user = await makeUser('doctor')
    const result = await signIn(user.email.toUpperCase(), user.password)
    expect(result.status).toBe(200)
    expect(Object.keys(result.json.user).sort()).toEqual(['_id', 'designation', 'email', 'is_admin', 'name'])
    const cookie = result.res.headers.get('set-cookie')!
    expect(cookie).toContain(`${SESSION_COOKIE}=`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=lax/i)
    expect((await call(me, { as: result.res.cookies.get(SESSION_COOKIE)!.value })).json.user.email).toBe(user.email)
  })

  it('answers a wrong password and an unknown account identically', async () => {
    const user = await makeUser('doctor')
    const wrong = await signIn(user.email, 'not-the-password')
    const unknown = await signIn('nobody@example.test', 'not-the-password')
    expect(wrong.status).toBe(401)
    expect(unknown.json).toEqual(wrong.json)
  })

  it('refuses operator injection and unexpected fields', async () => {
    expect((await call(login, { body: { email: { $ne: null }, password: 'x' } })).status).toBe(400)
    expect((await call(login, { body: { email: 'a@example.test', password: 'x', is_admin: true } })).status).toBe(400)
  })

  it('bounds repeated attempts, including a later correct one', async () => {
    const user = await makeUser('doctor')
    for (let i = 0; i < 5; i++) expect((await signIn(user.email, 'wrong-guess')).status).toBe(401)
    const blocked = await signIn(user.email, user.password)
    expect(blocked.status).toBe(429)
    expect(Number(blocked.res.headers.get('retry-after'))).toBeGreaterThan(0)
    // A different address is not locked out by one attacker.
    expect((await signIn(user.email, user.password, '203.0.113.99')).status).toBe(200)
  })

  it('counts parallel guesses', async () => {
    const user = await makeUser('doctor')
    const results = await Promise.all(Array.from({ length: 12 }, () => signIn(user.email, 'wrong-guess')))
    expect(results.filter(r => r.status === 401)).toHaveLength(5)
    expect(results.filter(r => r.status === 429)).toHaveLength(7)
  })

  it('ignores a disabled account', async () => {
    const user = await makeUser('doctor')
    await User.updateOne({ _id: user.id }, { disabledAt: new Date() })
    expect((await signIn(user.email, user.password)).status).toBe(401)
  })
})

describe('session verification', () => {
  const sign = (claims: object, secret: string, options: jwt.SignOptions = {}) =>
    jwt.sign(claims, secret, { issuer: 'sheltercare', audience: 'sheltercare-staff', expiresIn: 60, ...options })

  async function forged(build: (sid: string, userId: string) => string) {
    const user = await makeUser('admin')
    const { sid } = jwt.decode(user.token) as { sid: string }
    return (await call(listDogs, { as: build(sid, user.id) })).status
  }

  it('rejects a missing, malformed or foreign-signed session', async () => {
    expect((await call(listDogs)).status).toBe(401)
    expect((await call(listDogs, { as: 'garbage' })).status).toBe(401)
    expect(await forged((sid, sub) => sign({ sid, sub }, 'devsecret'))).toBe(401)
    expect(await forged((sid, sub) => sign({ sid, sub }, randomBytes(48).toString('hex')))).toBe(401)
    expect(await forged((sid, sub) => jwt.sign({ sid, sub }, '', { algorithm: 'none' }))).toBe(401)
    expect((await call(listDogs, { headers: { cookie: 'sh_token=anything' } })).status).toBe(401)
  })

  it('rejects an expired token and a token for another audience', async () => {
    const secret = process.env.JWT_SECRET!
    const expired = { sid: '', sub: '', exp: Math.floor(Date.now() / 1000) - 10 }
    expect(await forged((sid, sub) => jwt.sign({ ...expired, sid, sub }, secret, { issuer: 'sheltercare', audience: 'sheltercare-staff' }))).toBe(401)
    expect(await forged((sid, sub) => sign({ sid, sub }, secret, { audience: 'elsewhere' }))).toBe(401)
  })

  it('rejects a session the database has expired or forgotten', async () => {
    const user = await makeUser('doctor')
    await Session.updateMany({ userId: user.id }, { expiresAt: new Date(Date.now() - 1000) })
    expect((await call(listDogs, { as: user })).status).toBe(401)
  })

  it('ends the session server-side on sign out', async () => {
    const user = await makeUser('doctor')
    expect((await call(listDogs, { as: user })).status).toBe(200)
    expect((await call(logout, { as: user, method: 'POST' })).status).toBe(200)
    expect((await call(listDogs, { as: user })).status).toBe(401)
    expect((await call(me, { as: user })).json).toEqual({ user: null })
  })

  it('uses the current role, not the one the token was issued with', async () => {
    const admin = await makeUser('admin')
    expect((await call(listStaff, { as: admin })).status).toBe(200)
    await User.updateOne({ _id: admin.id }, { is_admin: false })
    expect((await call(listStaff, { as: admin })).status).toBe(403)

    const doctor = await makeUser('doctor')
    await User.updateOne({ _id: doctor.id }, { designation: 'paravet' })
    expect((await call(me, { as: doctor })).json.user.designation).toBe('paravet')

    await User.updateOne({ _id: doctor.id }, { $inc: { authVersion: 1 } })
    expect((await call(listDogs, { as: doctor })).status).toBe(401)
    await User.deleteOne({ _id: admin.id })
    expect((await call(listDogs, { as: admin })).status).toBe(401)
  })

  it('fails closed when the secret is missing or unsafe', async () => {
    const user = await makeUser('doctor')
    const secret = process.env.JWT_SECRET
    try {
      for (const value of ['', 'devsecret']) {
        process.env.JWT_SECRET = value
        expect((await call(listDogs, { as: user })).status).toBe(503)
        expect((await signIn(user.email, user.password)).status).toBe(503)
      }
    } finally {
      process.env.JWT_SECRET = secret
      await LoginAttempt.deleteMany({})
    }
  })
})

describe('cross-site request protection', () => {
  const body = { name: 'Synthetic', photos: [] }
  const post = async (headers: Record<string, string | undefined>) =>
    (await call(admit, { as: await makeUser('doctor'), body, headers: { ...admissionKey(), ...headers } })).status

  it('refuses state changes from another origin or with none', async () => {
    expect(await post({ origin: 'https://attacker.example' })).toBe(403)
    expect(await post({ origin: 'null' })).toBe(403)
    expect(await post({ origin: undefined })).toBe(403)
    expect(await post({ origin: undefined, 'sec-fetch-site': 'cross-site' })).toBe(403)
    expect(await post({ origin: undefined, 'sec-fetch-site': 'same-origin' })).toBe(201)
  })

  it('honours a configured application origin', async () => {
    process.env.APP_ORIGIN = 'https://shelter.example'
    try {
      expect(await post({})).toBe(403)
      expect(await post({ origin: 'https://shelter.example' })).toBe(201)
    } finally {
      delete process.env.APP_ORIGIN
    }
  })

  it('accepts only JSON bodies of bounded size', async () => {
    const user = await makeUser('doctor')
    const send = (headers: Record<string, string>, raw: string) => call(admit, { as: user, raw, headers: { ...admissionKey(), ...headers } })
    expect((await send({ 'content-type': 'text/plain' }, '{}')).status).toBe(415)
    expect((await send({ 'content-type': 'application/json' }, '{oops')).status).toBe(400)
    expect((await send({ 'content-type': 'application/json' }, JSON.stringify({ remarks: 'x'.repeat(70_000) }))).status).toBe(413)
  })
})
