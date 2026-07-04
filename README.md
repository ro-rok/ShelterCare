# ShelterCare

A production-ready Next.js (App Router) app for managing dog shelter medical records. Ships with MongoDB Atlas (Mongoose), Cloudinary uploads, and WhatsApp notifications (Twilio or WhatsApp Cloud API). Deployable to Vercel.

## Tech
- Next.js 14 App Router, TypeScript, Tailwind CSS
- Mongoose (MongoDB Atlas)
- Cloudinary image uploads
- WhatsApp notifications via Twilio or Cloud API

## Getting Started
1. Install deps

```bash

pnpm i # or npm i / yarn
```
2. Set environment variables `.env.local`:
```bash
# Database
MONGODB_URI=your_mongodb_connection_string
MONGODB_DB=sheltercare

# Auth
JWT_SECRET=your_jwt_secret

# Cloudinary (required for PDF upload)
CLOUDINARY_CLOUD_NAME=xxx
CLOUDINARY_API_KEY=xxx
CLOUDINARY_API_SECRET=xxx

# WhatsApp Cloud API
WHATSAPP_CLOUD_API_TOKEN=EAAG...
WHATSAPP_PHONE_NUMBER_ID=123456789012345

# Optional
SEED_TOKEN=devseed
CRON_SECRET=cronsecret
NEXT_PUBLIC_BASE_URL=http://localhost:3000
```
3. Run dev (works with or without env vars)
```bash
pnpm dev
```

### Demo Mode
If no MongoDB URI is provided, the app automatically uses **mock data** with:
- 6 sample dog records with realistic data
- Placeholder images from Unsplash
- All features work (filtering, search, CRUD operations)
- Perfect for testing and demonstrations

## API Routes
- `POST /api/dogs` create
- `GET /api/dogs` list with filters: `condition,severity,vaccination,reporter,q,admissionFrom,admissionTo`, plus `sort`, `page`, `limit`
- `GET /api/dogs/[id]` fetch one
- `PUT /api/dogs/[id]` limited update: `lastDripTime, remarks, bloodTest, prescription, generalCondition`
- `DELETE /api/dogs/[id]`
- `POST /api/upload/pdf` Cloudinary PDF upload
- `POST /api/notify` WhatsApp via Cloud API
- `POST /api/reminders` Cron-triggered reminders (send to reporter numbers). Send header `x-cron-secret`
- `GET /api/dogs/stats` Basic analytics
- `POST /api/seed` Seed sample data. Send header `x-seed-token`

### Auth
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`

JWT is stored in an HttpOnly cookie. Only authenticated users can write. Paravets can only create dogs and edit lastFeedingTime/lastDripTime; doctors have full edit rights.

## Vercel Deployment
- Push to GitHub, import repo in Vercel
- Set Environment Variables (above) in Vercel dashboard
- Add Cron Job for reminders (e.g., daily)
  - Path: `/api/reminders`
  - Method: POST
  - Header: `x-cron-secret: <CRON_SECRET>`

## Cloudinary Notes
- `app/api/upload` accepts multipart file with `file` and optional `folder`
- For client upload, use `components/UploadButton`

## WhatsApp Reminders (Cloud API)
- Example message template generated in `utils/notifications.ts`:
  "Reminder: Check on {{dogName}} ({{condition}} case). Last updated {{daysAgo}} days ago."
- Ensure `WHATSAPP_PHONE_NUMBER_ID` and token are set; `to` must be an E.164 number, e.g. `+1234567890`

Cron example (Vercel Cron or external):
- Path: `/api/notify/run`
- Method: POST
- Header: `x-cron-secret: <CRON_SECRET>`
- Body: `{ "to": "+1234567890" }`

## CSV Export
- Client-side button `ExportCSVButton` converts current list to CSV

## Screens
- `/dogs` Dashboard with filters, card/table views, pagination, analytics
- `/admit` New admission, conditional fields, uploads, prescription preview
- 

## Security
- All secrets via env. Seed and cron routes check per-request headers

## License
MIT

