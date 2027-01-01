import { NextResponse, type NextRequest } from 'next/server'
import { route } from '@/lib/api/route'
import { reconcileDocuments } from '@/lib/services/documents'

async function run(req: NextRequest, forceDryRun = false) {
  const dryRun = forceDryRun || req.nextUrl.searchParams.get('apply') !== 'true'
  const given = Number(req.nextUrl.searchParams.get('limit') ?? 25)
  const limit = Number.isFinite(given) ? given : 25
  return NextResponse.json(await reconcileDocuments({ dryRun, limit }))
}

// Vercel scheduler invocations are GET and therefore never apply reconciling writes.
export const GET = route('cron', ({ req }) => run(req, true))
export const POST = route('cron', ({ req }) => run(req))
