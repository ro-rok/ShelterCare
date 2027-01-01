# ShelterCare

A Next.js app for running an animal shelter: admissions, ABC and IPD/OPD episodes, daily treatments, ABC-to-IPD transfer, staff accounts and alerts. Single shelter, deployable to Vercel with MongoDB Atlas.

## Tech
- Next.js 16 App Router, TypeScript, plain CSS. The staff app is in `components/rounds/`; its HTTP adapter is `lib/client/rounds-http.ts`
- Mongoose 9 / MongoDB (**a replica set is required**, because writes use transactions; Atlas, including the free tier, is one)
- Cloudinary authenticated document storage; persistent simulated notification jobs (real WhatsApp delivery is not implemented in Stage 3)

## Getting started

Node 22.12 or newer in the Node 22 LTS line (`^22.12.0`). On Vercel, select Node.js `22.x`; the `engines` range deliberately keeps deployments on the line used by the verification suite.

```bash
npm ci
```

Create `.env.local`:

```bash
MONGODB_URI=<connection string of a development replica set>
MONGODB_DB=sheltercare_synthetic
JWT_SECRET=<output of: openssl rand -base64 48>
```

There is no fallback data and no default secret. Without these the API answers `503`.

For a local database, start `mongod --replSet rs0` and run `rs.initiate()` once. To fill an empty, local database with synthetic records and three `@example.test` accounts:

```bash
MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm run seed:synthetic -- --db sheltercare_synthetic
```

The seed tool refuses any non-local host, any database whose name does not end in `_synthetic`, `_test` or `_demo`, and any database that already has data. It prints a generated password unless `SEED_PASSWORD` is set.

```bash
npm run dev
```

## First administrator

There is no public registration. Create the first administrator doctor once, from a trusted machine:

```bash
MONGODB_URI='<connection string>' npm run admin:create -- --db <database> --email <email> --name "<name>"
```

The password is prompted for (or read from `ADMIN_PASSWORD`). The administrator then creates other staff in the app. `--recover` resets a locked-out administrator.

**Upgrading an existing installation:** read [docs/MIGRATION.md](docs/MIGRATION.md) first. It includes a check of every administrator account. Stage 3 architecture is documented in [docs/DOCUMENTS.md](docs/DOCUMENTS.md), [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md), and [docs/DEMO.md](docs/DEMO.md).

## Roles

| Operation | Administrator doctor | Doctor | Paravet |
|---|:-:|:-:|:-:|
| Read records, admit, upload permitted images | ✓ | ✓ | ✓ |
| Upload prescription PDFs and blood-test reports | ✓ | ✓ | |
| Edit logistics, feeding and drip times | ✓ | ✓ | ✓ |
| Record today's treatment | ✓ | ✓ | ✓ |
| Correct name, age, gender and identification mark | ✓ | ✓ | ✓ |
| Edit other profile and clinical fields | ✓ | ✓ | |
| Audited corrections, ABC-to-IPD transfer, release, deceased | ✓ | ✓ | |
| View case audit history | ✓ | ✓ | |
| Detach incorrectly associated documents | ✓ | ✓ | |
| Archive records, reopen mistaken closures, view staff/security audit, manage staff and notification jobs | ✓ | | |

Every API handler declares who may call it; anything else is refused. See [docs/API_AND_PERMISSIONS.md](docs/API_AND_PERMISSIONS.md) for exact contracts and field-level rules.

## API

All routes need a signed-in session unless noted. State-changing requests must come from the app's own origin. Changes to a record send the `expectedVersion` that was read; a stale one gets `409 VERSION_CONFLICT`.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/login` (public), `POST /api/auth/logout` (public), `GET /api/auth/me` | Sessions |
| `POST /api/auth/register` | Administrator creates a staff account |
| `GET /api/users/paravets`, `POST /api/users/paravets/reset`, `POST /api/users/[id]/access` | Staff list, password reset, revoke/restore |
| `POST /api/users/[id]/notification` | Configure notification eligibility/destination without exposing it |
| `GET/POST /api/dogs` | List, admit; admission requires an `Idempotency-Key` header |
| `GET/PUT /api/dogs/[id]` | Read, ordinary edit of an open case |
| `POST /api/dogs/[id]/treatments` | Today's treatment |
| `POST /api/dogs/[id]/treatments/correct` | Reasoned correction of any day |
| `POST /api/dogs/[id]/transfer-to-ipd` | ABC to IPD; needs an `Idempotency-Key` header |
| `POST /api/dogs/[id]/release`, `/deceased` | Close a case |
| `POST /api/dogs/[id]/correct`, `/archive`, `/reopen` | Reasoned correction; archive instead of delete; administrator-only reopening |
| `GET /api/dogs/[id]/audit`, `GET /api/audit/admin` | Authorized paginated audit history |
| `GET /api/dogs/stats`, `GET /api/dogs/pending-treatments` | Dashboard |
| `POST /api/documents`, `POST /api/dogs/[id]/documents` | Registry-backed uploads (multipart, one file, 3 MB) |
| `GET /api/documents/[documentId]`, `/content`, `POST .../detach` | Document metadata, authorized short-lived content redirect, doctor detachment |
| `POST /api/dogs/[id]/documents/detach-legacy` | Exact-match legacy public-reference detachment |
| `GET/POST /api/documents/reconcile` | Cron-only bounded dry-run/apply reconciliation |
| `POST /api/notify` | Queue a manual simulated notification (administrator; no caller-chosen recipient) |
| `GET /api/notifications/jobs`, `POST .../cancel`, `POST .../requeue` | Notification-job inspection and reasoned management |
| `GET/POST /api/notify/run`, `GET/POST /api/notifications/worker`, `POST /api/reminders` | Scheduler/worker/dry-run endpoints, cron-secret protected |

## Configuration

| Variable | Notes |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Required URI; database defaults to `sheltercare` |
| `JWT_SECRET` | Required: at least 32 random characters |
| `APP_ORIGIN` | Optional, comma-separated allowed origins; defaults to the request host |
| `CRON_SECRET` | At least 16 random characters, or scheduler routes answer `503` |
| `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Authenticated document storage; uploads fail closed when incomplete |
| `NOTIFY_TO` | Optional shared operational recipient fallback used for simulated job resolution |
| `DOCUMENT_PROVIDER` | Test-only override; production always resolves to Cloudinary and this variable must not be set in deployment |
| `NOTIFICATIONS_ENABLED`, `DEMO_MODE` | Legacy flags; they do not enable real delivery in the Stage 3 job engine |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` | Reserved legacy Twilio configuration; unused by Stage 3 jobs |
| `WHATSAPP_CLOUD_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Reserved legacy Meta configuration; unused by Stage 3 jobs |

Stage 3 contains no real messaging-provider adapter: notification jobs always use the deterministic simulator and nothing is sent to WhatsApp, Twilio or Meta. `NOTIFY_TO` and per-staff destinations are used only to resolve which staff members are eligible for simulated operational jobs; contact values are not exposed in API responses. Scheduler routes accept Vercel's `Authorization: Bearer <CRON_SECRET>` GET invocation or a controlled `x-cron-secret` invocation. `vercel.json` configures one free-tier-compatible daily `/api/notify/run` invocation at `0 2 * * *` UTC (the 07:30-08:30 Asia/Kolkata window). Hobby Vercel cron is at most once daily within the scheduled UTC hour, so exact-time delivery and minute-level retry execution are not promised.

New uploads use Cloudinary `authenticated` delivery and opaque registry references. Older document links are only inventoried by migration diagnostics; migrating them is a deployment prerequisite.

## Addresses

| Address | What it is |
|---|---|
| `/` | Public website, with **Log in** |
| `/demo` | Guided demo on invented records (`/demo?tour=1` plays it) |
| `/app/login` | Staff sign-in |
| `/app` | The staff app |

## Isolated public demo

A separate browser-local synthetic demo lives in `demo/` and builds independently:

```bash
npm run demo:build
npm run demo:preview
npm run check:demo
```

It holds the website at `/` and a guided demo of the app at `/app/`. It uses versioned localStorage only: no MongoDB, production cookies, Cloudinary, Twilio/Meta, production API mutations or real personal data. Visitors can switch simulated roles and reset the demo. It does not demonstrate real transaction guarantees; those are evidenced by the backend replica-set tests. See [docs/DEMO.md](docs/DEMO.md).

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run demo:build
npm run check:demo
npm run check:secrets
```

`npm test` runs unit, integration and database tests. The last two start a throwaway MongoDB replica set (the first run downloads a MongoDB binary); no Docker and no real database or provider.

## Conventions

The shelter calendar is Asia/Kolkata; instants are stored in UTC. A calendar date (admission, release, treatment day) is stored as `00:00Z` of that shelter day. A date-time without a zone is shelter wall-clock time. See `lib/domain/calendar.ts`.

## License
MIT
