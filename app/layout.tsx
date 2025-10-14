import './globals.css'
import type { Metadata } from 'next'
import Header from '@/components/Header'
import ToastProvider from '@/components/ToastProvider'
import ClientOnly from '@/components/ClientOnly'

export const metadata: Metadata = {
  title: 'ShelterCare',
  description: 'Dog shelter management for medical records and treatments',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                  document.documentElement.classList.add('dark')
                } else {
                  document.documentElement.classList.remove('dark')
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-screen bg-white text-gray-900 antialiased dark:bg-gray-950 dark:text-gray-100">
        <ClientOnly>
          <Header />
          <ToastProvider />
          {children}
        </ClientOnly>
      </body>
    </html>
  )
}