'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { BarChart3, Menu, X, Download } from 'lucide-react'
import { LanguageSwitcher } from '@/components/language-switcher'
import { useTranslation } from '@/lib/i18n'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function Navbar() {
  const [open, setOpen] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isStandalone, setIsStandalone] = useState(false)
  const { t, lang } = useTranslation()

  const installLabel = lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'

  useEffect(() => {
    // 1. تسجيل الـ Service Worker لتفعيل التثبيت على سطح المكتب
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }

    // 2. إخفاء الزر إذا كان المستخدم يفتح البرنامج من تطبيق سطح المكتب المثبت بالفعل
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsStandalone(true)
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  async function handleInstallApp() {
    if (installPrompt) {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null)
        setIsStandalone(true)
      }
    } else {
      alert(
        lang === 'ar'
          ? 'لتثبيت InsightFlow على سطح المكتب:\nاضغط على أيقونة التثبيت (شاشة وبها سهم) في أقصى يمين شريط عنوان المتصفح، أو اختر من قائمة المتصفح (⋮) -> تثبيت التطبيق (Install InsightFlow).'
          : 'To install InsightFlow on your desktop:\nClick the Install icon in the right side of your browser address bar, or open the browser menu (⋮) -> Install InsightFlow.'
      )
    }
  }

  const links = [
    { label: t.features, href: '#features' },
    { label: t.dashboard, href: '#dashboard' },
    { label: t.insights, href: '#insights' },
    { label: t.faq, href: '#faq' },
  ]

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div className="mx-auto mt-3 w-[min(1120px,calc(100%-1.5rem))]">
        <nav className="glass flex items-center justify-between rounded-2xl px-4 py-2.5 shadow-lg shadow-black/20">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <BarChart3 className="h-5 w-5 text-primary-foreground" />
            </span>
            <span className="text-base font-semibold tracking-tight">InsightFlow</span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <LanguageSwitcher />
            {!isStandalone && (
              <Button
                type="button"
                variant="outline"
                onClick={handleInstallApp}
                className="gap-1.5 border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
              >
                <Download className="h-4 w-4" />
                {installLabel}
              </Button>
            )}
            <Link href="/login">
              <Button variant="ghost" className="text-muted-foreground hover:text-foreground">
                {t.signIn}
              </Button>
            </Link>
            <Link href="/login?mode=demo">
              <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
                {t.tryLiveDemo}
              </Button>
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <LanguageSwitcher />
            <button
              type="button"
              aria-label="Toggle menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>

        {open && (
          <div className="glass mt-2 flex flex-col gap-1 rounded-2xl p-3 md:hidden">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-2 flex flex-col gap-2">
              {!isStandalone && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOpen(false)
                    handleInstallApp()
                  }}
                  className="w-full gap-1.5 border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
                >
                  <Download className="h-4 w-4" />
                  {installLabel}
                </Button>
              )}
              <Link href="/login" onClick={() => setOpen(false)}>
                <Button variant="ghost" className="w-full">{t.signIn}</Button>
              </Link>
              <Link href="/login?mode=demo" onClick={() => setOpen(false)}>
                <Button className="w-full bg-primary text-primary-foreground hover:bg-primary/90">
                  {t.tryLiveDemo}
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}