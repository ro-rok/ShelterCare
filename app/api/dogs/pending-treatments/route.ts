import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { pendingTreatments } from '@/lib/services/queries'

export const GET = route('case:read', async () => NextResponse.json(await pendingTreatments()))
