#!/usr/bin/env node
// One-time setup of the first administrator doctor, or recovery of a locked-out one.
//
//   MONGODB_URI=... node scripts/create-admin.mjs --db <database> --email <email> --name "<name>" [--recover]
//
// The password is read from ADMIN_PASSWORD or standard input, never from the command line.
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'

const fail = message => {
  console.error(message)
  process.exit(1)
}

const { values } = parseArgs({
  options: { db: { type: 'string' }, email: { type: 'string' }, name: { type: 'string' }, recover: { type: 'boolean' } },
})
const uri = process.env.MONGODB_URI
if (!uri) fail('Set MONGODB_URI')
if (!values.db || !values.email || !values.name) fail('Required: --db <database> --email <email> --name "<name>"')
const email = values.email.trim().toLowerCase()

async function readPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD
  const hidden = new Writable({ write: (_chunk, _encoding, done) => done() })
  if (process.stdin.isTTY) process.stderr.write('Password (hidden): ')
  const reader = createInterface({ input: process.stdin, output: hidden, terminal: Boolean(process.stdin.isTTY) })
  const answer = await new Promise(resolve => reader.once('line', resolve))
  reader.close()
  if (process.stdin.isTTY) process.stderr.write('\n')
  return answer
}

const password = await readPassword()
if (password.length < 12 || Buffer.byteLength(password) > 72) fail('The password must be 12 characters to 72 bytes')

await mongoose.connect(uri, { dbName: values.db, serverSelectionTimeoutMS: 10_000 })
try {
  const db = mongoose.connection.db
  const users = db.collection('users')
  await users.createIndex({ email: 1 }, { unique: true })
  const hasAdmin = await users.findOne({ is_admin: true, designation: 'doctor', disabledAt: null })
  const existing = await users.findOne({ email })
  if (!values.recover && hasAdmin) fail('An administrator already exists. Use --recover to reset one deliberately.')
  if (!values.recover && existing) fail('That email already has an account. Use --recover to promote and reset it.')

  const now = new Date()
  const account = {
    name: values.name.trim(),
    password: await bcrypt.hash(password, 10),
    designation: 'doctor',
    is_admin: true,
    disabledAt: null,
    updatedAt: now,
  }
  let id = existing?._id
  if (existing) {
    await users.updateOne({ _id: id }, { $set: account, $inc: { authVersion: 1 } })
    await db.collection('sessions').deleteMany({ userId: String(id) })
  } else {
    id = (await users.insertOne({ ...account, email, authVersion: 0, createdAt: now })).insertedId
  }
  await db.collection('auditevents').insertOne({
    recordType: 'staff',
    recordId: String(id),
    operation: existing ? 'staff.recover-admin' : 'staff.bootstrap-admin',
    actor: { userId: 'setup-cli', name: 'Setup tool', role: 'operator' },
    at: now,
    requestId: randomUUID(),
  })
  console.log(`Administrator ${existing ? 'recovered' : 'created'} in database "${values.db}".`)
} finally {
  await mongoose.disconnect()
}
