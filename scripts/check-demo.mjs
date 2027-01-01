import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The standalone demo by default; the build also checks the copy it places inside the app.
const root = resolve(process.argv[2] ?? new URL('../demo/dist', import.meta.url).pathname)
const files = []
function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) walk(path)
    else files.push(path)
  }
}
try { walk(root) } catch {
  console.error(`${root} does not exist; build the demo first`)
  process.exit(1)
}
if (!files.some(file => file.endsWith('index.html')) || !files.some(file => file.endsWith('.js'))) {
  console.error('demo build is incomplete')
  process.exit(1)
}
if (files.some(file => file.endsWith('.map'))) {
  console.error('demo build must not ship sourcemaps')
  process.exit(1)
}

const forbidden = [
  /MONGODB(?:_URI|_DB)/,
  /CLOUDINARY_(?:CLOUD_NAME|API_KEY|API_SECRET)/,
  /TWILIO_(?:ACCOUNT_SID|AUTH_TOKEN)/,
  /WHATSAPP_CLOUD_API_TOKEN/,
  /JWT_SECRET/,
  /CRON_SECRET/,
  /from ['\"]mongoose['\"]/,
  /res\.cloudinary\.com/i,
  /api\.cloudinary\.com/i,
  /api\.twilio\.com/i,
  /graph\.facebook\.com/i,
  /\/api\/(?:dogs|notify|notifications|documents|auth|users|upload)/,
  /sc_session/,
]
const findings = []
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  for (const pattern of forbidden) {
    if (pattern.test(text)) findings.push(`${file}: ${pattern}`)
  }
}
if (findings.length) {
  console.error(`Forbidden production/server references in static demo:\n${findings.join('\n')}`)
  process.exit(1)
}
console.log(`demo isolation scan passed: ${files.length} static files`)
