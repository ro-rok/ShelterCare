#!/usr/bin/env node
// Fills a throwaway local database with invented records. It refuses anything that is not
// on this machine and named as disposable, and never deletes existing data.
//
//   MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 npm run seed:synthetic -- --db demo_synthetic
import { randomBytes, randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'

const fail = message => {
  console.error(message)
  process.exit(1)
}

const { values } = parseArgs({ options: { db: { type: 'string' } } })
const uri = process.env.MONGODB_URI
if (!uri || !values.db) fail('Set MONGODB_URI and pass --db <name>')
if (!/_(synthetic|test|demo)$/.test(values.db)) fail('The database name must end in _synthetic, _test or _demo')
const local = /^mongodb:\/\/(?:[^@/]*@)?(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|\?|$)/
if (!local.test(uri) || uri.split('/')[2].includes(',')) fail('Only a single local MongoDB host is allowed')

const password = process.env.SEED_PASSWORD || randomBytes(12).toString('base64url')
if (password.length < 12) fail('SEED_PASSWORD must be at least 12 characters')

const DAY = 86_400_000
const shelterToday = new Date(`${new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`)
const daysAgo = n => new Date(shelterToday.getTime() - n * DAY)

await mongoose.connect(uri, { dbName: values.db, serverSelectionTimeoutMS: 10_000 })
try {
  const db = mongoose.connection.db
  if (await db.collection('users').estimatedDocumentCount()) fail('This database already has data; use a new name')
  const hash = await bcrypt.hash(password, 10)
  const now = new Date()
  const staff = [
    ['Demo Admin', 'admin@example.test', 'doctor', true],
    ['Demo Doctor', 'doctor@example.test', 'doctor', false],
    ['Demo Paravet', 'paravet@example.test', 'paravet', false],
  ].map(([name, email, designation, is_admin]) => ({
    name, email, designation, is_admin, password: hash, authVersion: 0, disabledAt: null, createdAt: now, updatedAt: now,
  }))
  await db.collection('users').insertMany(staff)

  const record = fields => ({
    caseId: randomUUID(), version: 0, status: 'active', transferStatus: 'none', photos: [], treatments: [],
    generalCondition: [], severity: 'Low', vaccination: { known: false }, bloodTest: { required: false, reports: [] },
    createdAt: now, updatedAt: now, ...fields,
  })
  await db.collection('dogs').insertMany([
    record({
      name: 'ABC-101', tokenNumber: '101', caseType: 'abc', admissionDate: daysAgo(6), generalCondition: ['ABC'], photos: [],
      feederName: 'Synthetic Feeder', feederContact: '+910000000000', pickupLocality: 'Test Street', kennelCluster: 'KL-1',
      pickupCabDriver: 'Synthetic Driver', identificationMark: 'White paw', pickupBy: 'Synthetic Volunteer',
    }),
    record({ name: 'Synthetic Bruno', photos: [], caseType: 'ipd-opd', admissionDate: daysAgo(2), generalCondition: ['CKD'], severity: 'High', pickupLocality: 'Sample Road' }),
    record({ name: 'Synthetic Mira', photos: [], caseType: 'ipd-opd', admissionDate: daysAgo(9), status: 'released', releaseDate: daysAgo(1) }),
  ])
  console.log(`Seeded "${values.db}". Sign in as admin@example.test, doctor@example.test or paravet@example.test.`)
  if (!process.env.SEED_PASSWORD) console.log(`Generated password for all three: ${password}`)
} finally {
  await mongoose.disconnect()
}
