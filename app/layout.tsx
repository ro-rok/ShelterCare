import type { Metadata, Viewport } from 'next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { Analytics } from '@vercel/analytics/react'
import ShelterApp from '@/components/rounds/production/ShelterApp'

export const metadata: Metadata = {
  title: 'ShelterCare',
  description: 'Daily care records for an animal shelter',
  icons: { icon: '/Favicon.png', shortcut: '/Favicon.png', apple: '/Favicon.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f7f9fb' }

// The app lives in the layout so it is never remounted between addresses, and unsaved text survives.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ShelterApp />
        {children}
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  )
}
