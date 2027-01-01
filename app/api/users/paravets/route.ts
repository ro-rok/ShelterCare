import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'
import { listStaff } from '@/lib/services/staff'

export const GET = route('staff:manage', async ({ req }) => {
  return NextResponse.json({ items: await listStaff(req.nextUrl.searchParams.get('all') === 'true') })
})
