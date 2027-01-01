#!/usr/bin/env node
// Looks for committed credentials in tracked and new files, and in the whole git history.
// Prints file and rule only, never the matched text.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const RULES = {
  'mongodb-uri-with-password': /mongodb(\+srv)?:\/\/[^\s:"'/<]+:(?!<)[^\s@"'<]{4,}@/,
  'private-key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'aws-access-key': /AKIA[0-9A-Z]{16}/,
  'cloudinary-url': /cloudinary:\/\/\d{6,}:[A-Za-z0-9_-]{10,}@/,
  'twilio-sid': /AC[a-f0-9]{32}/,
  'meta-token': /EAA[A-Za-z0-9]{60,}/,
  'assigned-secret':
    /(JWT_SECRET|CRON_SECRET|SEED_TOKEN|TWILIO_AUTH_TOKEN|CLOUDINARY_API_SECRET|WHATSAPP_CLOUD_API_TOKEN)\s*=\s*["']?(?!<|your|change|example|\$)[A-Za-z0-9_+/=-]{16,}/,
}
const SKIP = /(^|\/)(package-lock\.json|node_modules\/|\.next\/)/

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
const findings = new Set()
const scan = (where, text) => {
  for (const [rule, pattern] of Object.entries(RULES)) if (pattern.test(text)) findings.add(`${where}: ${rule}`)
}

const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean)
for (const file of files) {
  if (SKIP.test(file)) continue
  try {
    scan(file, readFileSync(file, 'utf8'))
  } catch {}
}

let commit = ''
let file = ''
for (const line of git('log', '-p', '--all', '--unified=0', '--no-color').split('\n')) {
  if (line.startsWith('commit ')) commit = line.slice(7, 14)
  else if (line.startsWith('+++ ')) file = line.slice(6)
  else if (line.startsWith('+') && !SKIP.test(file)) scan(`history ${commit} ${file}`, line)
}

if (findings.size) {
  console.error([...findings].join('\n'))
  process.exit(1)
}
console.log(`No credential patterns in ${files.length} files or in git history.`)
