import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import User from '@/models/User'
import { getSessionUser } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const me = getSessionUser()
  if (!me || !me.is_admin || me.designation !== 'doctor') {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 })
  }
  const { userId, newPassword } = await req.json()
  if (!userId || !newPassword) return NextResponse.json({ message: 'userId and newPassword required' }, { status: 400 })

  await connectDB()
  const user = await User.findById(userId)
  if (!user) return NextResponse.json({ message: 'User not found' }, { status: 404 })
  if (user.designation !== 'paravet') return NextResponse.json({ message: 'Only paravets can be reset here' }, { status: 400 })

  user.password = newPassword // will be hashed by pre-save hook
  await user.save()
  return NextResponse.json({ success: true })
}


