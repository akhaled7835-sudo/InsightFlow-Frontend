import { Navbar } from '@/components/navbar'
import { Hero } from '@/components/hero'
import { Features } from '@/components/features'
import { DashboardPreview } from '@/components/dashboard-preview'
import { AiInsights } from '@/components/ai-insights'
import { Faq } from '@/components/faq'
import { Footer } from '@/components/footer'

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <Navbar />
      <Hero />
      <Features />
      <DashboardPreview />
      <AiInsights />
      <Faq />
      <Footer />
    </main>
  )
}