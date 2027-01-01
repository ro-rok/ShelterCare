import { NextResponse } from 'next/server'
import { route } from '@/lib/api/route'

export const GET = route('optional', async ({ actor }) => {
  const user = actor && {
    _id: actor.id,
    name: actor.name,
    email: actor.email,
    designation: actor.designation,
    is_admin: actor.isAdmin,
  }
  return NextResponse.json({ user })
})
