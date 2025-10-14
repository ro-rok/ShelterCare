import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import User from '@/models/User'
import { getSessionUser } from '@/lib/auth'

export async function GET(_req: NextRequest) {
  const me = await getSessionUser()
  if (!me || !me.is_admin || me.designation !== 'doctor') {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 })
  }
  await connectDB()
  const paravets = await User.find({ designation: 'paravet' }).select('_id name email designation is_admin createdAt')
  return NextResponse.json({ items: paravets })
}


