"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { apiRequest, getSession } from "@/lib/api"
import { KeyRound, ShieldAlert, Sparkles, Copy, Check, Loader2, ShieldCheck, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"

type LicenseStatus = {
  isLifetimePaid: boolean
  isAdmin: boolean
  isExpired: boolean
  trialEndsAt: string
  daysRemaining: number
}

// بيانات الدفع الخاصة بك
const INSTAPAY_ADDRESS = "akhaled7835@instapay"
const WHATSAPP_NUMBER = "+201006848409"
const LIFETIME_PRICE = "800 دولار أمريكي ($800)"
const MASTER_ADMIN_EMAIL = "akhaled7835@gmail.com"

export function LicenseGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isProtectedRoute = pathname?.startsWith("/dashboard")

  const [status, setStatus] = useState<LicenseStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [isMasterAdmin, setIsMasterAdmin] = useState(false)

  // حالة إدخال كود التفعيل للعميل المنتهية فترته أو الراغب في الترقية
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [redeemCode, setRedeemCode] = useState("")
  const [redeemLoading, setRedeemLoading] = useState(false)
  const [redeemError, setRedeemError] = useState<string | null>(null)
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null)

  // حالة لوحة المدير (توليد الأكواد + تفعيل عميل بالإيميل)
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [generatedCode, setGeneratedCode] = useState<string | null>(null)
  const [genLoading, setGenLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [clientEmail, setClientEmail] = useState("")
  const [activateMsg, setActivateMsg] = useState<string | null>(null)

  async function fetchLicenseStatus() {
    const session = getSession()
    if (!session?.token || session.isDemo) return

    const emailMatch = session.email?.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()
    if (emailMatch) {
      setIsMasterAdmin(true)
    }

    setLoading(true)
    try {
      const data = await apiRequest<LicenseStatus>("/api/auth/license-status", {
        method: "GET",
      })
      setStatus(data)
      if (data.isAdmin || emailMatch) {
        setIsMasterAdmin(true)
      }
    } catch {
      // في حال فشل الطلب لا نوقف التطبيق إلا إذا رجع 402
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isProtectedRoute) {
      fetchLicenseStatus()
    }
  }, [isProtectedRoute, pathname])

  async function handleRedeemCode(e: React.FormEvent) {
    e.preventDefault()
    if (!redeemCode.trim()) return

    setRedeemLoading(true)
    setRedeemError(null)
    setRedeemSuccess(null)

    try {
      const res = await apiRequest<{ message: string }>("/api/auth/redeem-code", {
        method: "POST",
        body: JSON.stringify({ code: redeemCode.trim().toUpperCase() }),
      })
      setRedeemSuccess(res.message || "تم تفعيل النسخة الدائمة بنجاح!")
      setRedeemCode("")
      await fetchLicenseStatus()
      setTimeout(() => setShowUpgradeModal(false), 1500)
    } catch (err: any) {
      setRedeemError(err?.message || "كود التفعيل غير صحيح أو مستخدم مسبقاً.")
    } finally {
      setRedeemLoading(false)
    }
  }

  async function handleGenerateCode(codeType: "Lifetime" | "Trial") {
    setGenLoading(true)
    setGeneratedCode(null)
    setCopied(false)
    try {
      const res = await apiRequest<{ code: string }>("/api/admin/generate-code", {
        method: "POST",
        body: JSON.stringify({ codeType }),
      })
      setGeneratedCode(res.code)
    } catch (err: any) {
      alert(err?.message || "تعذر توليد الكود")
    } finally {
      setGenLoading(false)
    }
  }

  async function handleActivateByEmail(e: React.FormEvent) {
    e.preventDefault()
    if (!clientEmail.trim()) return
    setActivateMsg(null)
    try {
      const res = await apiRequest<{ message: string }>("/api/admin/activate-lifetime", {
        method: "POST",
        body: JSON.stringify({ clientEmail: clientEmail.trim() }),
      })
      setActivateMsg(res.message)
      setClientEmail("")
    } catch (err: any) {
      setActivateMsg(err?.message || "لم يتم العثور على العميل")
    }
  }

  function copyCode() {
    if (!generatedCode) return
    navigator.clipboard.writeText(generatedCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // إذا لم نكن داخل صفحات الداشبورد، اعرض الصفحة بشكل طبيعي
  if (!isProtectedRoute) {
    return <>{children}</>
  }

  const isLocked = Boolean(status && status.isExpired && !status.isLifetimePaid && !isMasterAdmin)

  // شاشة القفل الكاملة (عند انتهاء الـ 30 يوماً) أو نافذة الترقية اليدوية
  if (isLocked || showUpgradeModal) {
    return (
      <>
        {!isLocked && children}
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-md" dir="rtl">
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl sm:p-8">
            {!isLocked && (
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                className="absolute end-4 top-4 rounded-lg px-2.5 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                إغلاق ✕
              </button>
            )}

            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <ShieldAlert className="h-7 w-7" />
            </div>

            <h2 className="text-center text-2xl font-bold tracking-tight">
              {isLocked ? "انتهت فترة التجربة المجانية (30 يوماً)" : "الترقية إلى النسخة الدائمة مدى الحياة"}
            </h2>
            <p className="mt-2 text-center text-sm text-muted-foreground">
              جميع مشاريعك وبياناتك محفوظة بأمان. لتفعيل النسخة الدائمة مدى الحياة، حوّل قيمة الاشتراك وأدخل كود التفعيل.
            </p>

            <div className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="text-muted-foreground">قيمة التفعيل مدى الحياة (v1.0):</span>
                <span className="font-bold text-primary">{LIFETIME_PRICE}</span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-muted-foreground">الدفع عبر InstaPay:</span>
                <span className="font-mono font-semibold text-foreground" dir="ltr">{INSTAPAY_ADDRESS}</span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                بعد التحويل، أرسل صورة الإيصال على واتساب (<span dir="ltr">{WHATSAPP_NUMBER}</span>) لاستلام كود التفعيل فوراً.
              </p>
            </div>

            {redeemError && (
              <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                {redeemError}
              </div>
            )}
            {redeemSuccess && (
              <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {redeemSuccess}
              </div>
            )}

            <form onSubmit={handleRedeemCode} className="mt-5 flex flex-col gap-3">
              <label className="text-xs font-medium text-muted-foreground">
                هل لديك كود التفعيل؟ أدخله هنا لفتح المنصة مدى الحياة:
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  required
                  value={redeemCode}
                  onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                  placeholder="IF-PRO-XXXX-XXXX"
                  dir="ltr"
                  className="h-11 w-full rounded-xl border border-input bg-secondary/50 ps-10 pe-3 font-mono text-sm uppercase tracking-wider outline-none focus:border-primary"
                />
              </div>
              <Button type="submit" disabled={redeemLoading} className="h-11 w-full">
                {redeemLoading && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                تفعيل النسخة الدائمة الآن
              </Button>
            </form>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      {/* شريط تنبيه الأيام المتبقية لمن دخل بكود تجريبي */}
      {status && !status.isLifetimePaid && !isMasterAdmin && !loading && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200" dir="rtl">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            <span>
              أنت تستخدم النسخة التجريبية — متبقي <strong>{status.daysRemaining} يوم</strong> على انتهاء الفترة المجانية.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowUpgradeModal(true)}
            className="rounded-full bg-amber-500/20 px-3 py-0.5 font-semibold text-amber-300 transition hover:bg-amber-500/30"
          >
            ترقية للنسخة الدائمة
          </button>
        </div>
      )}

      {/* زر لوحة التحكم السريعة في الأكواد (يظهر لك وحدك كمدير النظام) */}
      {isMasterAdmin && (
        <div className="fixed bottom-5 left-1/2 z-[9999] -translate-x-1/2">
          <button
            type="button"
            onClick={() => setShowAdminModal(true)}
            style={{ backgroundColor: "#059669", color: "#ffffff" }}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-emerald-300/40 px-5 py-2.5 text-xs font-bold shadow-2xl transition-transform hover:scale-105 active:scale-95"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>إدارة الأكواد والتفعيل</span>
          </button>
        </div>
      )}

      {/* نافذة توليد الأكواد وتفعيل العملاء الخاصة بالمدير */}
      {showAdminModal && isMasterAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" dir="rtl">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-bold">
                <Sparkles className="h-5 w-5 text-emerald-400" />
                لوحة أكواد التفعيل (Admin)
              </h3>
              <button
                onClick={() => setShowAdminModal(false)}
                className="rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                إغلاق ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-secondary/30 p-4">
                <p className="mb-3 text-xs text-muted-foreground">
                  ولّد كوداً جديداً لإرساله لعميل جديد (يعمل لمرة واحدة فقط):
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    disabled={genLoading}
                    onClick={() => handleGenerateCode("Lifetime")}
                    className="bg-emerald-600 text-xs text-white hover:bg-emerald-500"
                  >
                    كود دائم (Lifetime)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={genLoading}
                    onClick={() => handleGenerateCode("Trial")}
                    className="text-xs"
                  >
                    كود تجربة 30 يوم
                  </Button>
                </div>

                {generatedCode && (
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
                    <span className="font-mono text-sm font-bold text-emerald-300" dir="ltr">
                      {generatedCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyCode}
                      className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs text-white hover:bg-emerald-500"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "تم النسخ" : "نسخ"}
                    </button>
                  </div>
                )}
              </div>

              <form onSubmit={handleActivateByEmail} className="rounded-xl border border-border bg-secondary/30 p-4">
                <p className="mb-2 text-xs text-muted-foreground">
                  أو فعّل حساب عميل مسجل مباشرة بالبريد الإلكتروني:
                </p>
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="client@email.com"
                    dir="ltr"
                    className="h-9 flex-1 rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-primary"
                  />
                  <Button type="submit" size="sm" className="text-xs">
                    تفعيل
                  </Button>
                </div>
                {activateMsg && (
                  <p className="mt-2 text-xs text-emerald-400">{activateMsg}</p>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {children}
    </>
  )
}