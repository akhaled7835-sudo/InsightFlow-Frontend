"use client";

import { ShieldCheck, Lock } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

const ZK_LABELS: Record<string, { title: string; subtitle: string }> = {
  ar: {
    title: "حماية وتشفير البيانات مفعّل (AES-256 & HTTPS)",
    subtitle: "بياناتك محمية بتشفير كامل أثناء النقل والتخزين مع عزل تام لمساحة عملك، وتُستخدم حصرياً لتحليل تقاريرك.",
  },
  en: {
    title: "Data Encryption & Workspace Isolation Active (AES-256)",
    subtitle: "Your datasets and reports are protected with full transit/storage encryption and strict workspace isolation, used solely for your analytics.",
  },
  de: {
    title: "Datenverschlüsselung & Mandantentrennung aktiv (AES-256)",
    subtitle: "Ihre Daten sind bei Übertragung und Speicherung verschlüsselt, strikt isoliert und werden ausschließlich für Ihre Analysen verwendet.",
  },
  es: {
    title: "Cifrado de Datos y Aislamiento Activos (AES-256)",
    subtitle: "Tus datos están protegidos con cifrado completo y aislamiento estricto por espacio de trabajo, usados únicamente para tus análisis.",
  },
  it: {
    title: "Crittografia Dati e Isolamento Attivi (AES-256)",
    subtitle: "I tuoi dati sono protetti con crittografia completa e isolamento rigido dell'area di lavoro, usati solo per le tue analisi.",
  },
  fr: {
    title: "Chiffrement des Données et Isolation Actifs (AES-256)",
    subtitle: "Vos données sont protégées par un chiffrement complet et une isolation stricte par espace de travail, utilisées uniquement pour vos analyses.",
  },
  ru: {
    title: "Шифрование данных и изоляция пространств активны (AES-256)",
    subtitle: "Ваши данные защищены шифрованием при передаче и хранении со строгой изоляцией рабочего пространства и используются только для вашей аналитики.",
  },
  tr: {
    title: "Veri Şifreleme ve Çalışma Alanı İzolasyonu Aktif (AES-256)",
    subtitle: "Verileriniz tam şifreleme ve sıkı çalışma alanı izolasyonu ile korunur ve yalnızca kendi analizleriniz için kullanılır.",
  },
};

export function ZeroKnowledgeBadge({ compact = false }: { compact?: boolean }) {
  const { lang } = useTranslation();
  const text = ZK_LABELS[lang] || ZK_LABELS.en!;

  if (compact) {
    return (
      <span
        title={text.subtitle}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300"
      >
        <Lock className="h-3 w-3 text-emerald-400" />
        {text.title}
      </span>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
        <ShieldCheck className="h-5 w-5" />
      </span>
      <div>
        <p className="text-xs font-bold text-emerald-300 sm:text-sm">{text.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-emerald-100/80">{text.subtitle}</p>
      </div>
    </div>
  );
}