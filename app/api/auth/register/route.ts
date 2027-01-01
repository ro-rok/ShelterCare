import { NextResponse } from 'next/server'
import { readBody, route } from '@/lib/api/route'
import { createStaffSchema } from '@/lib/api/staffValidation'
import { createStaff } from '@/lib/services/staff'

// Not a public sign-up: an administrator doctor creates staff accounts.
export const POST = route('staff:manage', async ({ req, actor, requestId }) => {
  const input = await readBody(req, createStaffSchema)
  return NextResponse.json(await createStaff(actor, input, requestId), { status: 201 })
})
