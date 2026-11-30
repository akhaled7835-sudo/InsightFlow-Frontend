import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { LicenseGuard } from '@/components/LicenseGuard'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  applicationName: 'InsightFlow',
  title: 'InsightFlow — AI-Powered Business Intelligence',
  description:
    'Upload Excel and CSV files, auto-clean your data, and get interactive dashboards, KPI visualizations, and AI-powered business insights in seconds.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'InsightFlow',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#0f172a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${inter.variable} bg-background`}>
      <body className="font-sans antialiased">
        <LicenseGuard>{children}</LicenseGuard>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}