import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { beforeEach, describe, expect, inject, it } from 'vitest'
import { migrate as untypedMigrate } from '../../scripts/migrate.mjs'

interface MigrationResult {
  applied: boolean
  changes: Record<string, number>
  conflicts: { kind: string }[]
  timeFieldSummary: Record<string, number>
  timeDiagnostics: { recordId: string; field: string; classification: string; conversion: string }[]
  documentMigration: Record<string, number>
}
const migrate = untypedMigrate as unknown as (connection: mongoose.Connection, options?: object) => Promise<MigrationResult>
const run = promisify(execFile)
const id = () => new mongoose.Types.ObjectId()
const db = () => mongoose.connection.db!
const dogs = () => db().collection('dogs')
const snapshot = async () => ({
  dogs: await dogs().find({}).sort({ _id: 1 }).toArray(),
  users: await db().collection('users').find({}).sort({ _id: 1 }).toArray(),
})

beforeEach(async () => {
  await mongoose.connect(process.env.MONGODB_URI!, { dbName: process.env.MONGODB_DB })
  await db().dropDatabase()
})

const entry = (day: string, text: string) => ({ date: new Date(`${day}T00:00:00Z`), text, enteredBy: { userId: 'u', name: 'N' } })
const link = (other: mongoose.Types.ObjectId, direction: string) => ({ linkedRecordId: other, direction, transferDate: new Date('2025-01-07T06:00:00Z') })

async function legacyData() {
  const [source, successor, withHistory, statusOnly] = [id(), id(), id(), id()]
  await dogs().insertMany([
    // Transferred before successors carried a unique source id.
    { _id: source, caseType: 'abc', status: 'active', transferLink: link(successor, 'abc-to-ipd'), treatments: [entry('2025-01-02', 'abc day')] },
    { _id: successor, caseType: 'ipd-opd', admissionDate: new Date('2025-01-07T00:00:00Z'), transferLink: link(source, 'ipd-from-abc'), transferStatus: 'moved-from-abc', treatments: [entry('2025-01-02', 'abc day')] },
    // Each of these has exactly one of the two fields the old migration looked for.
    { _id: withHistory, treatments: [entry('2025-02-01', 'must survive')] },
    { _id: statusOnly, transferStatus: 'moved-to-ipd' },
  ])
  await db().collection('users').insertOne({ email: 'self-made@example.test', is_admin: true, password: 'plaintext-from-seed' })
  return { source, successor, withHistory, statusOnly }
}

describe('migration', () => {
  it('writes nothing on a dry run', async () => {
    await legacyData()
    const before = await snapshot()
    const result = await migrate(mongoose.connection)
    expect(result.applied).toBe(false)
    expect(result.changes['caseId added']).toBe(4)
    expect(await snapshot()).toEqual(before)
  })

  it('fills only missing fields, preserves history, and does nothing the second time', async () => {
    const ids = await legacyData()
    const first = await migrate(mongoose.connection, { apply: true })
    expect(first.changes).toMatchObject({ 'treatments added': 1, 'transferSourceId added': 1, 'account authVersion added': 1 })

    const get = (_id: mongoose.Types.ObjectId) => dogs().findOne({ _id })
    expect((await get(ids.withHistory))!.treatments[0].text).toBe('must survive')
    expect((await get(ids.statusOnly))!).toMatchObject({ transferStatus: 'moved-to-ipd', treatments: [] })
    expect((await get(ids.source))!).toMatchObject({ transferStatus: 'moved-to-ipd', caseId: String(ids.source), version: 0 })
    expect((await get(ids.successor))!).toMatchObject({ caseId: String(ids.source), transferSourceId: ids.source })
    expect(first.conflicts.map(c => c.kind).sort()).toEqual(['review-administrator', 'unhashed-password', 'unlinked-transfer'])

    const after = await snapshot()
    expect((await migrate(mongoose.connection, { apply: true })).changes).toEqual({})
    expect(await snapshot()).toEqual(after)
  })

  it('reports damage and repairs a reset transfer status only when asked', async () => {
    const [reset, itsSuccessor, erased, fromErased, twice] = [id(), id(), id(), id(), id()]
    await dogs().insertMany([
      { _id: reset, caseType: 'abc', transferStatus: 'none', treatments: [] },
      { _id: itsSuccessor, transferLink: link(reset, 'ipd-from-abc'), treatments: [] },
      { _id: erased, transferStatus: 'moved-to-ipd', treatments: [] },
      { _id: fromErased, admissionDate: new Date('2025-01-07T00:00:00Z'), transferLink: link(erased, 'ipd-from-abc'), treatments: [entry('2025-01-03', 'x')] },
      { _id: twice, transferStatus: 'moved-to-ipd', severity: 'Extreme' },
      { _id: id(), transferLink: link(twice, 'ipd-from-abc') },
      { _id: id(), transferLink: link(twice, 'ipd-from-abc') },
    ])
    const result = await migrate(mongoose.connection, { apply: true })
    expect(result.conflicts.map(c => c.kind).sort())
      .toEqual(['duplicate-successors', 'invalid-severity', 'possibly-erased-history', 'transfer-status-reset'])
    expect((await dogs().findOne({ _id: reset }))!.transferStatus).toBe('none')
    expect(await dogs().countDocuments({ transferSourceId: twice })).toBe(0)

    await migrate(mongoose.connection, { apply: true, repairTransferStatus: true })
    expect((await dogs().findOne({ _id: reset }))!.transferStatus).toBe('moved-to-ipd')
    expect(await db().collection('auditevents').countDocuments({ operation: 'migration.repair-transfer-status' })).toBe(1)
  })

  it('gives old treatment entries an id and reports ones without a date', async () => {
    const [twice, undated] = [id(), id()]
    await dogs().insertMany([
      { _id: twice, treatments: [entry('2025-03-01', 'first'), entry('2025-03-01', 'second')] },
      { _id: undated, treatments: [{ text: 'no date' }] },
    ])
    const first = await migrate(mongoose.connection, { apply: true })
    expect(first.changes['treatment entryId added']).toBe(3)
    expect(first.conflicts.map(c => c.kind)).toEqual(expect.arrayContaining(['treatment-without-date', 'duplicate-treatment-day']))
    const saved = (await dogs().findOne({ _id: twice }))!.treatments
    expect(new Set(saved.map((t: { entryId: string }) => t.entryId)).size).toBe(2)
    expect(saved.map((t: { text: string }) => t.text)).toEqual(['first', 'second'])
    expect((await migrate(mongoose.connection, { apply: true })).changes).toEqual({})
  })

  it('leaves a status unrepaired when its audit event cannot be written', async () => {
    const [source, successor] = [id(), id()]
    await dogs().insertMany([
      { _id: source, caseType: 'abc', caseId: 'c', version: 0, transferStatus: 'none', treatments: [] },
      { _id: successor, caseId: 'c', version: 0, transferStatus: 'moved-from-abc', transferSourceId: source, transferLink: link(source, 'ipd-from-abc'), treatments: [] },
    ])
    const admin = () => mongoose.connection.db!.admin()
    await admin().command({ configureFailPoint: 'failCommand', mode: { times: 1 }, data: { failCommands: ['insert'], errorCode: 2 } })
    try {
      await expect(migrate(mongoose.connection, { apply: true, repairTransferStatus: true })).rejects.toThrow()
    } finally {
      await admin().command({ configureFailPoint: 'failCommand', mode: 'off' })
    }
    expect((await dogs().findOne({ _id: source }))!.transferStatus).toBe('none')
  })

  it('converts wall-clock times once, only when asked and only before the cut-off', async () => {
    const old = id(), recent = id()
    await dogs().insertMany([
      { _id: old, lastDripTime: new Date('2025-01-01T10:00:00Z'), updatedAt: new Date('2025-01-01T10:00:00Z') },
      { _id: recent, lastDripTime: new Date('2025-01-01T10:00:00Z'), updatedAt: new Date('2026-06-01T00:00:00Z') },
    ])
    await expect(migrate(mongoose.connection, { convertLegacyWallclock: true })).rejects.toThrow('legacy-before')
    const options = { apply: true, convertLegacyWallclock: true, legacyBefore: new Date('2026-01-01T00:00:00Z') }
    const first = await migrate(mongoose.connection, options)
    expect(first.changes['legacy date-times converted']).toBe(1)
    expect(first.conflicts.map(c => c.kind)).toEqual(['wallclock-skipped'])
    await migrate(mongoose.connection, options)
    expect((await dogs().findOne({ _id: old }))!.lastDripTime.toISOString()).toBe('2025-01-01T04:30:00.000Z')
    expect((await dogs().findOne({ _id: recent }))!.lastDripTime.toISOString()).toBe('2025-01-01T10:00:00.000Z')
  })

  it('classifies mixed legacy time formats and skips date-only or invalid values', async () => {
    const midnight = id(), boundary = id(), invalid = id()
    await dogs().insertMany([
      { _id: midnight, lastDripTime: new Date('2025-01-02T00:00:00Z'), updatedAt: new Date('2025-01-02T00:00:00Z') },
      { _id: boundary, lastFeedingTime: new Date('2025-01-02T00:30:00Z'), updatedAt: new Date('2025-01-02T00:30:00Z') },
      { _id: invalid, surgeryTime: '2025-01-02 10:00 local', updatedAt: new Date('2025-01-02T10:00:00Z') },
    ])
    const options = { convertLegacyWallclock: true, legacyBefore: new Date('2026-01-01T00:00:00Z') }
    const dry = await migrate(mongoose.connection, options)
    expect(dry.applied).toBe(false)
    expect(dry.timeFieldSummary).toMatchObject({ scanned: 3, dateOnlyUtcMidnight: 1, ambiguousInstantOrLegacyWallclock: 1, invalidFormat: 1 })
    const diagnostic = (recordId: mongoose.Types.ObjectId, field: string) =>
      dry.timeDiagnostics.find(item => item.recordId === String(recordId) && item.field === field)
    expect(diagnostic(midnight, 'lastDripTime')).toMatchObject({ classification: 'date-only-utc-midnight', conversion: 'skipped-date-only' })
    expect(diagnostic(boundary, 'lastFeedingTime')).toMatchObject({ classification: 'ambiguous-instant-or-legacy-wallclock', conversion: 'eligible' })
    expect(diagnostic(invalid, 'surgeryTime')).toMatchObject({ classification: 'invalid-format', conversion: 'not-eligible' })
    expect(dry.conflicts.map(c => c.kind).sort()).toEqual(['legacy-time-invalid-format', 'wallclock-date-only-skipped'])

    await migrate(mongoose.connection, { ...options, apply: true })
    // 00:30 typed as Indian wall time crosses the previous UTC day when corrected.
    expect((await dogs().findOne({ _id: boundary }))!.lastFeedingTime.toISOString()).toBe('2025-01-01T19:00:00.000Z')
    expect((await dogs().findOne({ _id: midnight }))!.lastDripTime.toISOString()).toBe('2025-01-02T00:00:00.000Z')
    expect((await dogs().findOne({ _id: invalid }))!.surgeryTime).toBe('2025-01-02 10:00 local')
  })

  it('reports inconsistent transfer markers and malformed legacy document references without rewriting them', async () => {
    const source = id(), successor = id(), wrong = id(), documents = id(), sharedOne = id(), sharedTwo = id()
    const sharedUrl = 'https://res.cloudinary.com/synthetic/shared.jpg'
    await dogs().insertMany([
      { _id: source, transferStatus: 'moved-to-ipd', transferLink: link(successor, 'abc-to-ipd') },
      { _id: successor, transferStatus: 'none', transferSourceId: wrong, transferLink: link(source, 'ipd-from-abc') },
      { _id: documents, photos: ['https://res.cloudinary.com/synthetic/ok.jpg', ''], prescriptionImages: 'legacy-string', bloodTest: { reports: [{}] } },
      { _id: sharedOne, caseId: 'logical-one', photos: [sharedUrl, 'https://evil.example/not-cloudinary.jpg', 'doc:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'] },
      { _id: sharedTwo, caseId: 'logical-two', photos: [sharedUrl, 'doc:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'] },
    ])
    await db().collection('documents').insertMany([
      { documentId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', caseId: 'logical-two', recordId: String(sharedTwo), state: 'available', providerState: 'confirmed' },
      { documentId: 'cccccccccccccccccccccccccccccccc', caseId: 'logical-three', recordId: String(sharedTwo), state: 'available', providerState: 'confirmed' },
    ])
    const result = await migrate(mongoose.connection)
    expect(result.conflicts.filter(c => c.kind === 'inconsistent-transfer-marker')).toHaveLength(2)
    expect(result.conflicts.filter(c => c.kind === 'legacy-document-reference')).toHaveLength(3)
    expect(result.conflicts.filter(c => c.kind === 'legacy-public-cloudinary-document').length).toBeGreaterThanOrEqual(3)
    expect(result.conflicts.filter(c => c.kind === 'unsupported-external-document-reference')).toHaveLength(1)
    expect(result.conflicts.filter(c => c.kind === 'ambiguous-document-ownership')).toHaveLength(2)
    expect(result.conflicts.filter(c => c.kind === 'inconsistent-registered-document')).toHaveLength(2)
    expect(result.documentMigration).toMatchObject({
      'legacy-public-cloudinary': 3,
      'unsupported-external-reference': 1,
      'registered-document': 1,
      'unresolved-registered-reference': 1,
      'registered-not-referenced': 1,
    })
    expect((await dogs().findOne({ _id: successor }))!.transferSourceId).toEqual(wrong)
    expect((await dogs().findOne({ _id: documents }))!.prescriptionImages).toBe('legacy-string')
    expect((await dogs().findOne({ _id: sharedOne }))!.photos).toContain(sharedUrl)
  })
})

describe('command-line tools', () => {
  const cli = (script: string, args: string[], env: Record<string, string> = {}) =>
    run(process.execPath, [`scripts/${script}`, ...args], {
      env: { PATH: process.env.PATH!, NODE_ENV: 'test', MONGODB_URI: inject('mongoUri'), ...env },
    }).then(r => ({ code: 0, out: r.stdout + r.stderr }), e => ({ code: e.code as number, out: String(e.stdout) + String(e.stderr) }))

  it('refuses to apply a migration without naming the database twice', async () => {
    expect((await cli('migrate.mjs', [])).out).toContain('pass --db')
    const result = await cli('migrate.mjs', ['--db', process.env.MONGODB_DB!, '--apply'])
    expect(result).toMatchObject({ code: 1 })
    expect(result.out).toContain('--confirm-db')
  })

  it('creates one administrator, then only recovers deliberately', async () => {
    const args = ['--db', process.env.MONGODB_DB!, '--email', 'Boss@example.test', '--name', 'Synthetic Boss']
    const env = { ADMIN_PASSWORD: 'synthetic-admin-password' }
    expect((await cli('create-admin.mjs', args, env)).code).toBe(0)
    const users = db().collection('users')
    const admin = (await users.findOne({ email: 'boss@example.test' }))!
    expect(admin).toMatchObject({ is_admin: true, designation: 'doctor' })
    expect(await bcrypt.compare(env.ADMIN_PASSWORD, admin.password)).toBe(true)

    expect((await cli('create-admin.mjs', args, env)).out).toContain('already exists')
    expect((await cli('create-admin.mjs', [...args, '--recover'], { ADMIN_PASSWORD: 'replacement-password-1' })).code).toBe(0)
    expect((await users.findOne({ _id: admin._id }))!.authVersion).toBe(1)
    expect((await cli('create-admin.mjs', args, { ADMIN_PASSWORD: 'short' })).code).toBe(1)
  })

  it('seeds only a local, disposable, empty database', async () => {
    const name = process.env.MONGODB_DB!
    const env = { SEED_PASSWORD: 'synthetic-seed-password' }
    expect((await cli('seed-synthetic.mjs', ['--db', 'sheltercare'], env)).out).toContain('must end in')
    for (const uri of ['mongodb+srv://cluster.example.net/', 'mongodb://db.example.net:27017/', 'mongodb://127.0.0.1:27017,db.example.net:27017/']) {
      expect((await cli('seed-synthetic.mjs', ['--db', name], { ...env, MONGODB_URI: uri })).out, uri).toContain('local')
    }
    expect((await cli('seed-synthetic.mjs', ['--db', name], env)).code).toBe(0)
    expect(await dogs().countDocuments()).toBe(3)
    expect((await cli('seed-synthetic.mjs', ['--db', name], env)).out).toContain('already has data')
  })
})
