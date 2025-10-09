import './globals.css'
import type { Metadata } from 'next'
import Header from '@/components/Header'
import ToastProvider from '@/components/ToastProvider'

export const metadata: Metadata = {
  title: 'ShelterCare',
  description: 'Dog shelter management for medical records and treatments',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh bg-white text-gray-900 antialiased dark:bg-gray-950 dark:text-gray-100">
        <Header />
        <ToastProvider />
        {children}
      </body>
    </html>
  )
}


