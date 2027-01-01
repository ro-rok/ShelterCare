import { existsSync } from 'node:fs'
import { PHASE_PRODUCTION_BUILD } from 'next/constants.js'

/** Addresses from before the app moved under /app. */
const MOVED = ['/login', '/register', '/admit', '/staff', '/notifications', '/audit']

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The website and the demo are a separate static build (`npm run site:build`) with no server code.
  async rewrites() {
    return [
      { source: '/', destination: '/site-files/index.html' },
      { source: '/demo', destination: '/site-files/app/index.html' },
    ]
  },
  async redirects() {
    return [
      ...MOVED.map(source => ({ source, destination: '/app' + source, permanent: false })),
      { source: '/dogs/:path*', destination: '/app/dogs/:path*', permanent: false },
      { source: '/users/:path*', destination: '/app/users/:path*', permanent: false },
    ]
  },
  async headers() {
    // The website shows the demo in a frame on its own origin. Nothing else may be framed.
    const sameOrigin = [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }]
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
      { source: '/demo', headers: sameOrigin },
      { source: '/site-files/:path*', headers: sameOrigin },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' }
    ]
  }
}

export default function config(phase) {
  // A build without the website would deploy a homepage that answers 404. Fail it, so the last release stays up.
  if (phase === PHASE_PRODUCTION_BUILD && !existsSync(new URL('./public/site-files/app/index.html', import.meta.url))) {
    throw new Error('The website and demo are not built. Build with `npm run build`.')
  }
  return nextConfig
}
