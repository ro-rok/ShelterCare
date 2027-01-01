/** Addresses from before the app moved under /app. */
const MOVED = ['/login', '/register', '/admit', '/staff', '/notifications', '/audit']

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The website and the demo are a separate static build (`npm run site:build`) with no server code.
  async rewrites() {
    return [
      { source: '/', destination: '/_site/index.html' },
      { source: '/demo', destination: '/_site/app/index.html' },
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
      { source: '/_site/:path*', headers: sameOrigin },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' }
    ]
  }
}

export default nextConfig
