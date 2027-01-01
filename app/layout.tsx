import type { Metadata, Viewport } from 'next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { Analytics } from '@vercel/analytics/react'

export const metadata: Metadata = {
  title: 'ShelterCare',
  description: 'Daily care records for an animal shelter',
  icons: { icon: '/Favicon.png', shortcut: '/Favicon.png', apple: '/Favicon.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f7f9fb' }

// The working app is under /app. The website at / and the demo at /demo are static files (next.config.mjs).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  )
}
