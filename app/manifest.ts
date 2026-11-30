import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'InsightFlow — AI Business Intelligence',
    short_name: 'InsightFlow',
    description:
      'AI-powered business intelligence platform that turns raw spreadsheets into interactive dashboards and executive insights.',
    start_url: '/login',
    display: 'standalone',
    background_color: '#0b1120',
    theme_color: '#0f172a',
    orientation: 'any',
    icons: [
      {
        src: '/icon',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  }
}