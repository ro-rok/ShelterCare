import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
// Avoid importing Node-only libs here; just check the presence of the cookie.

// Protect write routes: only allow authenticated users to POST/PUT/DELETE on /api/dogs and uploads/notify
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const method = req.method

  const isWrite = ['POST','PUT','DELETE','PATCH'].includes(method)
  const protectedApi = pathname.startsWith('/api/dogs') || pathname.startsWith('/api/upload') || pathname.startsWith('/api/notify')

  if (protectedApi && isWrite) {
    const token = req.cookies.get('sc_session')?.value
    if (!token) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/api/:path*']
}


