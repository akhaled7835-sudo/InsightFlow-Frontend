'use client'

import { useEffect, useState, Suspense } from 'react'
import { downloadExcelExecutiveDashboard } from '@/lib/exportExcelDashboard'
import { useSearchParams } from 'next/navigation'
import { DashboardShell } from '@/components/dashboard/dashboard-shell'
import { apiRequest } from '@/lib/api'
import { useWorkspaceRole } from '@/lib/useWorkspaceRole'
import { useTranslation, SUPPORTED_LANGUAGES } from '@/lib/i18n'
import { extractArabicTokens, formatLocalizedInsights } from '@/lib/insightTranslator'
import { decryptClientPayload } from '@/lib/crypto'
import type { BilingualAnalysisResult } from '@/lib/smartDataAnalyzer'
import {
  FileText,
  Sparkles,
  Plus,
  FileSpreadsheet,
  Lightbulb,
  FolderKanban,
  ArrowUpRight,
  CheckCircle2,
  Calendar,
  Download,
  Loader2,
} from 'lucide-react'
import Link from 'next/link'

type InsightItem = { title: string; description: string; severity?: string }

type ProjectReportItem = {
  projectId: string
  projectName: string
  datasetId: string
  fileName: string
  rowCount: number
  columnCount: number
  uploadedAt: string
  insights: InsightItem[]
  smartKpis?: Array<{ title: string; value: string; change?: string; isNegative?: boolean }>
  smartWidgets?: any[]
  analysisBilingual?: BilingualAnalysisResult
}

const INSTANT_LANG_DICT: Record<string, Array<[RegExp, string]>> = {
  de: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Dashboard-Auswertung ($1) — Gesamtproduktionsstatus'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Dashboard-Auswertung ($1) — Ausschuss- und B-Ware-Indikator'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Dashboard-Auswertung ($1) — Ausschuss- und B-Ware-Quote'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Dashboard-Auswertung ($1) — Maschinen- / Webstuhlleistung'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Dashboard-Auswertung ($1) — Schichtproduktivitätsvergleich'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Dashboard-Auswertung ($1) — Gesamtfinanzlage'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Dashboard-Auswertung ($1) — Zeitplan- und Ausführungsstatus'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Dashboard-Auswertung ($1) — Ausgaben nach Projektsektor'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Dashboard-Auswertung ($1) — Vergleich des Auftragnehmervolumens'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Dashboard-Kennzahl ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Ausschuss- und Abfallwarnung: $1 Fehlerquote'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Ausschuss- und Qualitätswarnung: $1 Fehlerquote'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Vollständigkeit der Produktionsdaten: $1'],
    [/Machine Audit:/gi, 'Maschinenprüfung:'],
    [/Highest Scrap Rate/gi, 'Höchste Ausschussquote'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Schichtanalyse: Erhöhter Ausschuss in'],
    [/Manufacturing Cost Variance:/gi, 'Abweichung der Herstellungskosten:'],
    [/Above Standard/gi, 'über dem Standard'],
    [/Recommendation:/gi, 'Empfehlung:'],
    [/Total first-grade output reached/gi, 'Die gesamte erstklassige Produktion erreichte'],
    [/of planned target\) across/gi, 'des geplanten Ziels) über'],
    [/production runs\./gi, 'Produktionsläufe.'],
    [/Total factory scrap recorded/gi, 'Der gesamte Werksausschuss betrug'],
    [/of total production\)/gi, 'der Gesamtproduktion)'],
    [/representing an estimated loss of/gi, 'was einem geschätzten Verlust von entspricht:'],
    [/leads factory output at/gi, 'führt die Werksproduktion an mit'],
    [/down to/gi, 'bis hin zu'],
    [/at/gi, 'mit'],
    [/achieved the highest output at/gi, 'erzielte die höchste Produktion mit'],
    [/compared to/gi, 'im Vergleich zu'],
    [/in/gi, 'in'],
    [/units/gi, 'Einheiten'],
    [/recorded a dashboard value of/gi, 'verzeichnete einen Dashboard-Wert von'],
  ],
  fr: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Lecture du tableau de bord ($1) — État global de la production'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Lecture du tableau de bord ($1) — Indicateur de rebut et second choix'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Lecture du tableau de bord ($1) — Taux de rebut et second choix'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Lecture du tableau de bord ($1) — Performance des machines / métiers'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Lecture du tableau de bord ($1) — Productivité par équipe'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Lecture du tableau de bord ($1) — Situation financière globale'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Lecture du tableau de bord ($1) — État des délais et de l’exécution'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Lecture du tableau de bord ($1) — Dépenses par secteur de projet'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Lecture du tableau de bord ($1) — Comparaison du volume des sous-traitants'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Indicateur clé ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Alerte rebuts et déchets : taux de défaut de $1'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Alerte rebut et qualité : taux de défaut de $1'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Complétude des journaux de production : $1'],
    [/Machine Audit:/gi, 'Audit machine :'],
    [/Highest Scrap Rate/gi, 'Taux de rebut le plus élevé'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Analyse des équipes : rebut élevé dans'],
    [/Manufacturing Cost Variance:/gi, 'Écart de coût de fabrication :'],
    [/Above Standard/gi, 'au-dessus du standard'],
    [/Recommendation:/gi, 'Recommandation :'],
    [/Total first-grade output reached/gi, 'La production totale de premier choix a atteint'],
    [/of planned target\) across/gi, 'de l’objectif prévu) sur'],
    [/production runs\./gi, 'ordres de fabrication.'],
    [/Total factory scrap recorded/gi, 'Le total des rebuts de l’usine s’élève à'],
    [/of total production\)/gi, 'de la production totale)'],
    [/representing an estimated loss of/gi, 'représentant une perte estimée à'],
    [/leads factory output at/gi, 'domine la production de l’usine avec'],
    [/down to/gi, 'jusqu’à'],
    [/at/gi, 'à'],
    [/achieved the highest output at/gi, 'a réalisé la plus forte production avec'],
    [/compared to/gi, 'contre'],
    [/in/gi, 'dans'],
    [/units/gi, 'unités'],
    [/recorded a dashboard value of/gi, 'a enregistré une valeur de'],
  ],
  es: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Lectura del panel ($1) — Estado general de producción'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Lectura del panel ($1) — Indicador de merma y segunda calidad'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Lectura del panel ($1) — Tasa de merma y segunda calidad'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Lectura del panel ($1) — Rendimiento de máquinas / telares'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Lectura del panel ($1) — Comparación de productividad por turno'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Lectura del panel ($1) — Posición financiera general'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Lectura del panel ($1) — Estado de cronograma y ejecución'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Lectura del panel ($1) — Gasto por sector de proyecto'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Lectura del panel ($1) — Comparación de volumen de contratistas'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Indicador clave ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Alerta de merma y desperdicio: tasa de defectos del $1'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Alerta de merma y calidad: tasa de defectos del $1'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Integridad de registros de producción: $1'],
    [/Machine Audit:/gi, 'Auditoría de máquina:'],
    [/Highest Scrap Rate/gi, 'Mayor tasa de merma'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Análisis de turnos: merma elevada en'],
    [/Manufacturing Cost Variance:/gi, 'Variación de costo de fabricación:'],
    [/Above Standard/gi, 'por encima del estándar'],
    [/Recommendation:/gi, 'Recomendación:'],
    [/Total first-grade output reached/gi, 'La producción total de primera calidad alcanzó'],
    [/of planned target\) across/gi, 'de la meta planificada) en'],
    [/production runs\./gi, 'corridas de producción.'],
    [/Total factory scrap recorded/gi, 'La merma total de fábrica registró'],
    [/of total production\)/gi, 'de la producción total)'],
    [/representing an estimated loss of/gi, 'lo que representa una pérdida estimada de'],
    [/leads factory output at/gi, 'lidera la producción de la planta con'],
    [/down to/gi, 'hasta'],
    [/at/gi, 'con'],
    [/achieved the highest output at/gi, 'logró la mayor producción con'],
    [/compared to/gi, 'en comparación con'],
    [/in/gi, 'en'],
    [/units/gi, 'unidades'],
    [/recorded a dashboard value of/gi, 'registró un valor en el panel de'],
  ],
  it: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Lettura dashboard ($1) — Stato generale della produzione'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Lettura dashboard ($1) — Indicatore scarti e seconda scelta'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Lettura dashboard ($1) — Tasso di scarto e seconda scelta'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Lettura dashboard ($1) — Prestazioni macchine / telai'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Lettura dashboard ($1) — Confronto produttività turni'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Lettura dashboard ($1) — Posizione finanziaria complessiva'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Lettura dashboard ($1) — Stato tempi ed esecuzione'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Lettura dashboard ($1) — Spesa per settore di progetto'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Lettura dashboard ($1) — Confronto volumi appaltatori'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Indicatore KPI ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Allerta scarti e rifiuti: tasso difetti del $1'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Allerta scarti e qualità: tasso difetti del $1'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Completezza registri di produzione: $1'],
    [/Machine Audit:/gi, 'Verifica macchina:'],
    [/Highest Scrap Rate/gi, 'Tasso di scarto più alto'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Analisi turni: scarti elevati in'],
    [/Manufacturing Cost Variance:/gi, 'Scostamento costi di produzione:'],
    [/Above Standard/gi, 'sopra lo standard'],
    [/Recommendation:/gi, 'Raccomandazione:'],
    [/Total first-grade output reached/gi, 'La produzione totale di prima scelta ha raggiunto'],
    [/of planned target\) across/gi, 'dell’obiettivo pianificato) su'],
    [/production runs\./gi, 'cicli di produzione.'],
    [/Total factory scrap recorded/gi, 'Lo scarto totale di fabbrica ha registrato'],
    [/of total production\)/gi, 'della produzione totale)'],
    [/representing an estimated loss of/gi, 'rappresentando una perdita stimata di'],
    [/leads plant output at/gi, 'guida la produzione dello stabilimento con'],
    [/down to/gi, 'fino a'],
    [/at/gi, 'a'],
    [/achieved the highest output at/gi, 'ha ottenuto la produzione più alta con'],
    [/compared to/gi, 'rispetto a'],
    [/in/gi, 'in'],
    [/units/gi, 'unità'],
    [/recorded a dashboard value of/gi, 'ha registrato un valore di'],
  ],
  ru: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Сводка дашборда ($1) — Общий статус производства'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Сводка дашборда ($1) — Показатель брака и второго сорта'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Сводка дашборда ($1) — Уровень брака и второго сорта'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Сводка дашборда ($1) — Производительность станков / ткацких машин'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Сводка дашборда ($1) — Сравнение производительности смен'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Сводка дашборда ($1) — Общее финансовое положение'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Сводка дашборда ($1) — Статус сроков и выполнения'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Сводка дашборда ($1) — Расходы по секторам проектов'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Сводка дашборда ($1) — Сравнение объемов подрядчиков'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Показатель KPI ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Предупреждение о браке и отходах: уровень дефектов $1'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Предупреждение о браке и качестве: уровень дефектов $1'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Полнота производственных журналов: $1'],
    [/Machine Audit:/gi, 'Аудит оборудования:'],
    [/Highest Scrap Rate/gi, 'Наивысший уровень брака'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Анализ смен: повышенный брак в'],
    [/Manufacturing Cost Variance:/gi, 'Отклонение производственной себестоимости:'],
    [/Above Standard/gi, 'выше норматива'],
    [/Recommendation:/gi, 'Рекомендация:'],
    [/Total first-grade output reached/gi, 'Общий выпуск продукции первого сорта составил'],
    [/of planned target\) across/gi, 'от планового задания) по'],
    [/production runs\./gi, 'производственным запускам.'],
    [/Total factory scrap recorded/gi, 'Общий заводской брак составил'],
    [/of total production\)/gi, 'от общего выпуска)'],
    [/representing an estimated loss of/gi, 'что составляет ориентировочные потери в размере'],
    [/leads plant output at/gi, 'лидирует по выпуску на заводе с показателем'],
    [/down to/gi, 'вплоть до'],
    [/at/gi, 'с показателем'],
    [/achieved the highest output at/gi, 'показала наивысший выпуск'],
    [/compared to/gi, 'по сравнению с'],
    [/in/gi, 'в'],
    [/units/gi, 'ед.'],
    [/recorded a dashboard value of/gi, 'зафиксировал значение на панели'],
  ],
  tr: [
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Production Status/gi, 'Kontrol Paneli Özeti ($1) — Genel Üretim Durumu'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & B-Grade Indicator/gi, 'Kontrol Paneli Özeti ($1) — Fire ve İkinci Kalite Göstergesi'],
    [/Dashboard Readout \((\d+\/\d+)\) — Scrap & Second-Grade Rate/gi, 'Kontrol Paneli Özeti ($1) — Fire ve İkinci Kalite Oranı'],
    [/Dashboard Readout \((\d+\/\d+)\) — Machine \/ Loom Performance/gi, 'Kontrol Paneli Özeti ($1) — Makine / Dokuma Tezgahı Performansı'],
    [/Dashboard Readout \((\d+\/\d+)\) — Shift Productivity Comparison/gi, 'Kontrol Paneli Özeti ($1) — Vardiya Verimlilik Karşılaştırması'],
    [/Dashboard Readout \((\d+\/\d+)\) — Overall Financial Position/gi, 'Kontrol Paneli Özeti ($1) — Genel Finansal Durum'],
    [/Dashboard Readout \((\d+\/\d+)\) — Schedule & Execution Status/gi, 'Kontrol Paneli Özeti ($1) — Zaman Çizelgesi ve Uygulama Durumu'],
    [/Dashboard Readout \((\d+\/\d+)\) — Expenditure by Project Sector/gi, 'Kontrol Paneli Özeti ($1) — Proje Sektörüne Göre Harcama'],
    [/Dashboard Readout \((\d+\/\d+)\) — Contractor Volume Comparison/gi, 'Kontrol Paneli Özeti ($1) — Yüklenici Hacim Karşılaştırması'],
    [/Dashboard KPI \((\d+\/\d+)\) — /gi, 'Kontrol Paneli KPI ($1) — '],
    [/Scrap & Waste Alert: ([\d.]+%) Defect Rate/gi, 'Fire ve Atık Uyarısı: %$1 Hata Oranı'],
    [/Scrap & Quality Alert: ([\d.]+%) Defect Rate/gi, 'Fire ve Kalite Uyarısı: %$1 Hata Oranı'],
    [/Production Log Completeness: ([\d.]+%)/gi, 'Üretim Kayıtları Bütünlüğü: $1'],
    [/Machine Audit:/gi, 'Makine Denetimi:'],
    [/Highest Scrap Rate/gi, 'En Yüksek Fire Oranı'],
    [/Shift Analysis: Elevated Scrap in/gi, 'Vardiya Analizi: Yüksek Fire Oranı —'],
    [/Manufacturing Cost Variance:/gi, 'Üretim Maliyeti Sapması:'],
    [/Above Standard/gi, 'standart üzeri'],
    [/Recommendation:/gi, 'Öneri:'],
    [/Total first-grade output reached/gi, 'Toplam birinci kalite üretim miktarı'],
    [/of planned target\) across/gi, 'planlanan hedefin) toplam'],
    [/production runs\./gi, 'üretim emrinde gerçekleşti.'],
    [/Total factory scrap recorded/gi, 'Toplam fabrika firesi'],
    [/of total production\)/gi, 'toplam üretimin)'],
    [/representing an estimated loss of/gi, 'tahmini mali kayıp:'],
    [/leads plant output at/gi, 'fabrika üretiminde lider durumda:'],
    [/down to/gi, 'en düşük'],
    [/at/gi, 'ile'],
    [/achieved the highest output at/gi, 'en yüksek üretime ulaştı:'],
    [/compared to/gi, 'karşılık'],
    [/in/gi, 'içinde'],
    [/units/gi, 'birim'],
    [/recorded a dashboard value of/gi, 'kontrol panelinde şu değeri kaydetti:'],
  ],
}

function translateEnglishInsightsInstant(items: InsightItem[], targetLang: string): InsightItem[] {
  const rules = INSTANT_LANG_DICT[targetLang]
  if (!rules) return items
  return items.map((item) => {
    let title = item.title
    let description = item.description
    for (const [pattern, replacement] of rules) {
      title = title.replace(pattern, replacement)
      description = description.replace(pattern, replacement)
    }
    return { ...item, title, description }
  })
}

function cleanMarkdownSymbols(text: string): string {
  if (!text) return ''
  return text
    .replace(/\*\*([^*]+)\*\*/g, '‹$1›')
    .replace(/\*+/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function classifyInsightStatus(
  title: string,
  description: string,
  lang: string,
  explicitSeverity?: string
): {
  level: 'positive' | 'warning' | 'danger'
  label: string
  badgeBg: string
  badgeColor: string
  borderColor: string
  dotColor: string
} {
  if (explicitSeverity === 'danger') {
    return {
      level: 'danger',
      label: lang === 'ar' ? 'خطر / يحتاج تدخل فوري' : 'High Risk',
      badgeBg: '#fef2f2',
      badgeColor: '#dc2626',
      borderColor: '#fecaca',
      dotColor: '#ef4444',
    }
  }
  if (explicitSeverity === 'positive') {
    return {
      level: 'positive',
      label: lang === 'ar' ? 'إيجابي / فرصة نمو' : 'Positive',
      badgeBg: '#f0fdf4',
      badgeColor: '#16a34a',
      borderColor: '#bbf7d0',
      dotColor: '#22c55e',
    }
  }
  if (explicitSeverity === 'warning') {
    return {
      level: 'warning',
      label: lang === 'ar' ? 'تحذير / يحتاج متابعة' : 'Warning',
      badgeBg: '#fffbeb',
      badgeColor: '#d97706',
      borderColor: '#fde68a',
      dotColor: '#f59e0b',
    }
  }

  const combined = `${title} ${description}`.toLowerCase()

  const isDanger =
    /خطر|مخاطر|خسارة|بالخسارة|عجز|اعتماد مرتفع|تركز مرتفع|تركّز|انخفاض حاد|تراجع|critical|high concentration|risk|loss|deficit|severe|decline|missing/i.test(
      combined
    )

  const isPositive =
    /اكتمال البيانات|100\s*%|تتصدر|الأعلى ربحية|تفوق|نمو|ارتفاع|إيجابي|completeness|leading|outperform|growth|top|optimal/i.test(
      combined
    )

  if (isDanger) {
    return {
      level: 'danger',
      label: lang === 'ar' ? 'خطر / يحتاج تدخل فوري' : 'High Risk',
      badgeBg: '#fef2f2',
      badgeColor: '#dc2626',
      borderColor: '#fecaca',
      dotColor: '#ef4444',
    }
  }

  if (isPositive && !/تحذير|تباين|متوازن نسبياً|variance|moderate|warning/i.test(combined)) {
    return {
      level: 'positive',
      label: lang === 'ar' ? 'إيجابي / فرصة نمو' : 'Positive',
      badgeBg: '#f0fdf4',
      badgeColor: '#16a34a',
      borderColor: '#bbf7d0',
      dotColor: '#22c55e',
    }
  }

  return {
    level: 'warning',
    label: lang === 'ar' ? 'تحذير / يحتاج متابعة' : 'Warning',
    badgeBg: '#fffbeb',
    badgeColor: '#d97706',
    borderColor: '#fde68a',
    dotColor: '#f59e0b',
  }
}

function resolveActualRowCount(rep: ProjectReportItem): number {
  if (rep.rowCount && rep.rowCount > 0) return rep.rowCount
  for (const ins of rep.insights) {
    const match = ins.description?.match(/(\d[\d,]*)\s*(?:صف|سجل|rows|records)/i)
    if (match?.[1]) {
      const parsed = Number(match[1].replace(/,/g, ''))
      if (parsed > 0) return parsed
    }
  }
  return rep.rowCount || 0
}

function resolveInsightsForLang(
  rep: ProjectReportItem,
  lang: string,
  tokenDict: Record<string, string>,
  multiLangCache: Record<string, InsightItem[]>
): InsightItem[] {
  const reportCacheKey = `${lang}::${rep.projectId}::${rep.fileName}`

  if (rep.analysisBilingual) {
    if (lang === 'ar' && rep.analysisBilingual.ar?.insights?.length) {
      return rep.analysisBilingual.ar.insights
    }
    if (lang === 'en' && rep.analysisBilingual.en?.insights?.length) {
      return rep.analysisBilingual.en.insights
    }
    if (multiLangCache[reportCacheKey]?.length) {
      return multiLangCache[reportCacheKey]!
    }
    if (rep.analysisBilingual.en?.insights?.length) {
      return translateEnglishInsightsInstant(rep.analysisBilingual.en.insights, lang)
    }
  }

  if (multiLangCache[reportCacheKey]?.length) {
    return multiLangCache[reportCacheKey]!
  }

  if (rep.insights.length > 0) {
    const formattedList = formatLocalizedInsights(rep.insights, lang, tokenDict)
    const mapped = formattedList.map((item, idx) => ({
      ...item,
      severity: rep.insights[idx]?.severity,
    }))
    return lang !== 'ar' && lang !== 'en'
      ? translateEnglishInsightsInstant(mapped, lang)
      : mapped
  }

  return []
}

function ReportsContent() {
  const searchParams = useSearchParams()
  const initialProjectId = searchParams?.get('projectId') || 'all'
  const { activeWorkspaceId, loading: roleLoading } = useWorkspaceRole()
  const { t, lang } = useTranslation()

  const [reports, setReports] = useState<ProjectReportItem[]>([])
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([])
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>(initialProjectId)
  const [loading, setLoading] = useState(true)
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null)
  const [tokenDict, setTokenDict] = useState<Record<string, string>>({})
  const [multiLangCache, setMultiLangCache] = useState<Record<string, InsightItem[]>>({})

  const currentLangObj =
    SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0]!

  useEffect(() => {
    if (roleLoading) return

    async function loadWorkspaceReports() {
      setLoading(true)
      try {
        let targetWsId =
          activeWorkspaceId && activeWorkspaceId !== 'default' ? activeWorkspaceId : ''

        if (!targetWsId) {
          const wsList = await apiRequest<any[]>('/api/workspaces').catch(() => [])
          if (Array.isArray(wsList) && wsList.length > 0) {
            targetWsId = wsList[0]?.id || wsList[0]?.workspaceId || ''
          }
        }

        let projList: Array<{ id: string; name: string }> = []

        if (targetWsId) {
          const rawProjects = await apiRequest<any>(
            `/api/workspaces/${targetWsId}/projects`
          ).catch(() => [])

          const projArray = Array.isArray(rawProjects)
            ? rawProjects
            : Array.isArray(rawProjects?.items)
              ? rawProjects.items
              : Array.isArray(rawProjects?.projects)
                ? rawProjects.projects
                : Array.isArray(rawProjects?.data)
                  ? rawProjects.data
                  : []

          projList = projArray
            .map((p: any) => {
              const pid = p.id || p.projectId
              if (!pid) return null
              const pname =
                p.name || p.title || p.projectName || p.Name || p.Title || 'Untitled Project'
              return { id: pid, name: pname }
            })
            .filter(Boolean) as Array<{ id: string; name: string }>
        }

        setProjects(projList)
        if (
          selectedProjectFilter !== 'all' &&
          !projList.some((p) => p.id === selectedProjectFilter)
        ) {
          setSelectedProjectFilter('all')
        }

        const uniqueReportsMap = new Map<string, ProjectReportItem>()

        await Promise.all(
          projList.map(async (proj) => {
            const key = `insightflow_project_files_${proj.id}`
            let cached: any[] = []
            try {
              cached = JSON.parse(localStorage.getItem(key) || '[]')
            } catch {
              cached = []
            }

            const [remoteFilesRaw, remoteDatasetsRaw] = await Promise.all([
              apiRequest<any>(`/api/projects/${proj.id}/files`).catch(() => []),
              apiRequest<any>(`/api/projects/${proj.id}/datasets`).catch(() => []),
            ])

            const extractList = (raw: any): any[] => {
              if (Array.isArray(raw)) return raw
              if (Array.isArray(raw?.items)) return raw.items
              if (Array.isArray(raw?.files)) return raw.files
              if (Array.isArray(raw?.datasets)) return raw.datasets
              if (Array.isArray(raw?.data)) return raw.data
              return []
            }

            const remoteFiles = [
              ...extractList(remoteFilesRaw),
              ...extractList(remoteDatasetsRaw),
            ]

            const cachedMap = new Map<string, any>(
              Array.isArray(cached)
                ? cached.flatMap((c: any) => [
                    [c.id, c],
                    [c.fileId, c],
                    [c.name, c],
                  ])
                : []
            )

            const filesSource = remoteFiles.length > 0 ? remoteFiles : cached

            if (!Array.isArray(filesSource) || filesSource.length === 0) return

            const updatedLocalItems: any[] = []

            await Promise.all(
              filesSource.map(async (ds: any) => {
                const dsId = ds.datasetId || ds.id
                const fname = ds.fileName || ds.originalFileName || ds.name || 'Dataset'
                const localMatch = cachedMap.get(dsId) || cachedMap.get(fname)
                const rows = localMatch?.rowCount ?? ds.rowCount ?? 0
                const cols = localMatch?.columnCount ?? ds.columnCount ?? 0

                let bilingualData: BilingualAnalysisResult | undefined =
                  localMatch?.analysisBilingual

                if (!bilingualData && dsId) {
                  const encryptedVault =
                    localMatch?.encryptedVaultPayload ||
                    localStorage.getItem(`insightflow_zk_dataset_${dsId}`)
                  if (encryptedVault) {
                    const decrypted = await decryptClientPayload<{
                      analysisBilingual?: BilingualAnalysisResult
                    }>(encryptedVault, {}).catch(
                      () => ({} as { analysisBilingual?: BilingualAnalysisResult })
                    )
                    if (decrypted?.analysisBilingual) {
                      bilingualData = decrypted.analysisBilingual
                    }
                  }
                }

                let insList: InsightItem[] =
                  Array.isArray(localMatch?.insights) && localMatch.insights.length > 0
                    ? localMatch.insights
                    : []

                if (insList.length === 0 && bilingualData) {
                  insList =
                    lang === 'en' ? bilingualData.en.insights : bilingualData.ar.insights
                }

                if (insList.length === 0 && dsId) {
                  const insRes = await apiRequest<any>(
                    `/api/analytics/datasets/${dsId}/insights`,
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        metrics: [],
                        groupBy: [],
                        filters: [],
                        comparisons: [],
                      }),
                    }
                  ).catch(() => null)

                  const rawIns = insRes?.insights || insRes?.Insights || []
                  if (Array.isArray(rawIns) && rawIns.length > 0) {
                    insList = rawIns.map((item: any) => ({
                      title: item.title || item.Title || 'Metric',
                      description: item.description || item.Description || item.message || '',
                      severity: item.severity,
                    }))
                  }
                }

                const bilingualEn = bilingualData?.en as any
                const smartKpis =
                  (lang !== 'ar' &&
                  Array.isArray(bilingualEn?.smartKpis) &&
                  bilingualEn.smartKpis.length > 0
                    ? bilingualEn.smartKpis
                    : null) ||
                  localMatch?.smartKpis ||
                  ds.smartKpis ||
                  []

                const smartWidgets =
                  (lang !== 'ar' &&
                  Array.isArray(bilingualEn?.smartWidgets) &&
                  bilingualEn.smartWidgets.length > 0
                    ? bilingualEn.smartWidgets
                    : null) ||
                  localMatch?.smartWidgets ||
                  ds.smartWidgets ||
                  []

                const uploadedAt =
                  localMatch?.uploadedAt || ds.uploadedAt || new Date().toISOString()

                updatedLocalItems.push({
                  ...(localMatch || {}),
                  id: dsId,
                  fileId: ds.fileId || ds.id,
                  name: fname,
                  rowCount: rows,
                  columnCount: cols,
                  insights: insList,
                  smartKpis,
                  smartWidgets,
                  analysisBilingual: bilingualData,
                  uploadedAt,
                })

                const dedupKey = `${proj.id}::${fname}`
                uniqueReportsMap.set(dedupKey, {
                  projectId: proj.id,
                  projectName: proj.name,
                  datasetId: dsId,
                  fileName: fname,
                  rowCount: rows,
                  columnCount: cols,
                  uploadedAt,
                  insights: insList,
                  smartKpis,
                  smartWidgets,
                  analysisBilingual: bilingualData,
                })
              })
            )

            if (updatedLocalItems.length > 0) {
  try {
    localStorage.setItem(key, JSON.stringify(updatedLocalItems))
  } catch {
    // localStorage quota exceeded — ignore caching error so reports still render
  }
}
          })
        )

        // Fallback: اقرأ أي ملفات متخزنة محلياً في localStorage حتى لو لم تطابق الـ API
        if (uniqueReportsMap.size === 0 && typeof window !== 'undefined') {
          const fallbackProjectsMap = new Map<string, string>()
          projList.forEach((p) => fallbackProjectsMap.set(p.id, p.name))

          Object.keys(localStorage)
            .filter((k) => k.startsWith('insightflow_project_files_'))
            .forEach((k) => {
              const pidFromKey = k.replace('insightflow_project_files_', '')
              try {
                const items = JSON.parse(localStorage.getItem(k) || '[]')
                if (Array.isArray(items)) {
                  items.forEach((item: any) => {
                    const fname = item.name || item.fileName || item.originalFileName || 'Dataset'
                    const pname =
                      fallbackProjectsMap.get(pidFromKey) ||
                      item.projectName ||
                      fname.replace(/\.[^.]+$/, '')
                    if (!fallbackProjectsMap.has(pidFromKey)) {
                      fallbackProjectsMap.set(pidFromKey, pname)
                    }
                    const bilingualEn = item?.analysisBilingual?.en as any
                    const dedupKey = `${pidFromKey}::${fname}`
                    if (!uniqueReportsMap.has(dedupKey)) {
                      uniqueReportsMap.set(dedupKey, {
                        projectId: pidFromKey,
                        projectName: pname,
                        datasetId: item.id || item.datasetId || fname,
                        fileName: fname,
                        rowCount: item.rowCount ?? 0,
                        columnCount: item.columnCount ?? 0,
                        uploadedAt: item.uploadedAt || new Date().toISOString(),
                        insights: Array.isArray(item.insights) ? item.insights : [],
                        smartKpis:
                          (lang !== 'ar' && Array.isArray(bilingualEn?.smartKpis)
                            ? bilingualEn.smartKpis
                            : null) ||
                          item.smartKpis ||
                          [],
                        smartWidgets:
                          (lang !== 'ar' && Array.isArray(bilingualEn?.smartWidgets)
                            ? bilingualEn.smartWidgets
                            : null) ||
                          item.smartWidgets ||
                          [],
                        analysisBilingual: item.analysisBilingual,
                      })
                    }
                  })
                }
              } catch {
                // ignore malformed entry
              }
            })

          if (projList.length === 0 && fallbackProjectsMap.size > 0) {
            setProjects(
              Array.from(fallbackProjectsMap.entries()).map(([id, name]) => ({ id, name }))
            )
          }
        }

        const collected = Array.from(uniqueReportsMap.values())
        collected.sort(
          (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        )
        setReports(collected)
      } catch (err) {
        console.error('Failed to load reports:', err)
      } finally {
        setLoading(false)
      }
    }

    loadWorkspaceReports()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceId, roleLoading])

  // تحسين ترجمة القيم الديناميكية لباقي اللغات الـ 6 وحفظها في الكاش
  useEffect(() => {
    if (lang === 'ar' || lang === 'en' || reports.length === 0) return

    const storageCacheKey = `insightflow_multilang_reports_${lang}`
    let storedMap: Record<string, InsightItem[]> = {}
    try {
      const parsed = JSON.parse(localStorage.getItem(storageCacheKey) || 'null')
      if (parsed && typeof parsed === 'object') {
        storedMap = parsed
        setMultiLangCache((prev) => ({ ...prev, ...parsed }))
      }
    } catch {
      // ignore
    }

    const targetLangName = currentLangObj.nativeName || lang

    reports.forEach((rep) => {
      const reportCacheKey = `${lang}::${rep.projectId}::${rep.fileName}`
      if (storedMap[reportCacheKey]?.length) return

      const baseInsights =
        rep.analysisBilingual?.en?.insights?.length
          ? rep.analysisBilingual.en.insights
          : rep.insights

      if (!baseInsights || baseInsights.length === 0) return

      const payloadToTranslate = baseInsights.map((ins) => ({
        title: ins.title,
        description: ins.description,
      }))

      fetch('/api/copilot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Translate all "title" and "description" values in the following JSON array accurately into ${targetLangName} (language code: "${lang}"). Keep all numbers, percentages, currency values, and technical terms accurate. Return ONLY a valid JSON array with the exact same structure [{"title": "...", "description": "..."}] and no markdown:\n${JSON.stringify(payloadToTranslate)}`,
        }),
      })
        .then((r) => r.json())
        .then((data) => {
          const raw = (data?.reply || '').replace(/```json|```/g, '').trim()
          const s = raw.indexOf('[')
          const e = raw.lastIndexOf(']')
          if (s !== -1 && e !== -1) {
            const translatedArr = JSON.parse(raw.slice(s, e + 1))
            if (Array.isArray(translatedArr) && translatedArr.length > 0) {
              const mergedInsights: InsightItem[] = translatedArr.map((item: any, idx: number) => ({
                title: item?.title || baseInsights[idx]?.title || '',
                description: item?.description || baseInsights[idx]?.description || '',
                severity: baseInsights[idx]?.severity,
              }))

              setMultiLangCache((prev) => {
                const next = { ...prev, [reportCacheKey]: mergedInsights }
                try {
                  const existingStored = JSON.parse(localStorage.getItem(storageCacheKey) || '{}')
                  localStorage.setItem(
                    storageCacheKey,
                    JSON.stringify({ ...existingStored, [reportCacheKey]: mergedInsights })
                  )
                } catch {
                  // ignore
                }
                return next
              })
            }
          }
        })
        .catch(() => null)
    })
  }, [reports, lang, currentLangObj.nativeName])

  useEffect(() => {
    const legacyReports = reports.filter((r) => !r.analysisBilingual)
    if (lang === 'ar' || legacyReports.length === 0) {
      setTokenDict({})
      return
    }

    const cacheKey = `insightflow_all_tokens_${lang}`
    let cachedDict: Record<string, string> = {}
    try {
      const parsed = JSON.parse(localStorage.getItem(cacheKey) || 'null')
      if (parsed && typeof parsed === 'object') {
        cachedDict = parsed
        setTokenDict(parsed)
      }
    } catch {
      // ignore
    }

    const allTokens = new Set<string>()
    legacyReports.forEach((r) =>
      extractArabicTokens(r.insights).forEach((tk) => allTokens.add(tk))
    )
    const missingTokens = Array.from(allTokens).filter((tk) => !cachedDict[tk])
    if (missingTokens.length === 0) return

    fetch('/api/copilot/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Translate each short Arabic word/phrase in this array into language "${lang}". Return ONLY a valid JSON object {"original": "translation"}:\n${JSON.stringify(missingTokens)}`,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        const raw = (data?.reply || '').replace(/```json|```/g, '').trim()
        const s = raw.indexOf('{')
        const e = raw.lastIndexOf('}')
        if (s !== -1 && e !== -1) {
          const parsed = JSON.parse(raw.slice(s, e + 1))
          if (parsed && typeof parsed === 'object') {
            setTokenDict((prev) => {
              const merged = { ...prev, ...parsed }
              localStorage.setItem(cacheKey, JSON.stringify(merged))
              return merged
            })
          }
        }
      })
      .catch(() => null)
  }, [reports, lang])

  async function handleDownloadLocalizedReport(rep: ProjectReportItem) {
    const key = `${rep.projectId}-${rep.fileName}`
    setDownloadingKey(key)
    try {
      const activeInsights = resolveInsightsForLang(rep, lang, tokenDict, multiLangCache)
      const actualRows = resolveActualRowCount(rep)
      const dir = currentLangObj.direction
      const formattedDate = new Date().toLocaleDateString('en-GB')

      const logoHtml = `
        <div style="display:inline-flex;align-items:center;gap:10px;direction:ltr;">
          <span style="font-family:'Segoe UI',system-ui,sans-serif;font-weight:800;font-size:21px;letter-spacing:-0.4px;color:#0f172a;">
            InsightFlow
          </span>
          <span style="display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;background:#3b82f6;box-shadow:0 3px 10px rgba(59,130,246,0.28);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 4v15a1 1 0 0 0 1 1h15" />
              <line x1="9" y1="16" x2="9" y2="13" />
              <line x1="13.5" y1="16" x2="13.5" y2="8" />
              <line x1="18" y1="16" x2="18" y2="11" />
            </svg>
          </span>
        </div>
      `

      const kpisHtml =
        rep.smartKpis && rep.smartKpis.length > 0
          ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:22px;">
              ${rep.smartKpis
                .map(
                  (k) => `
                <div style="padding:14px;border-radius:10px;border:1px solid #e2e8f0;background:#f8fafc;">
                  <div style="font-size:11px;color:#64748b;margin-bottom:4px;">${k.title}</div>
                  <div style="font-size:20px;font-weight:800;color:#0f172a;direction:ltr;text-align:${dir === 'rtl' ? 'right' : 'left'};">${k.value}</div>
                  ${k.change ? `<div style="font-size:11px;font-weight:700;margin-top:4px;color:${k.isNegative ? '#dc2626' : '#16a34a'};">${k.change}</div>` : ''}
                </div>`
                )
                .join('')}
            </div>`
          : ''

      const widgetsSummaryHtml =
        rep.smartWidgets && rep.smartWidgets.length > 0
          ? `<div style="margin-bottom:24px;padding:16px;border-radius:12px;border:1px solid #e2e8f0;background:#ffffff;page-break-inside:avoid;">
              <h2 style="margin:0 0 12px;font-size:15px;font-weight:800;color:#0f172a;">
                ${lang === 'ar' ? 'ملخص مؤشرات الأداء والعمليات (الغزل والنسيج)' : 'Operational & Textile Performance Summary'}
              </h2>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
                ${rep.smartWidgets
                  .map((w: any) => {
                    let body = ''
                    if (w.chartType === 'donut_share') {
                      body = `${w.primaryLabel}: <strong>${Number(w.primaryCount).toLocaleString('en-US')}</strong> (${w.percentage}%)`
                    } else if (w.chartType === 'comparison_bar' && Array.isArray(w.items)) {
                      body = w.items
                        .map((it: any) => `${it.label}: <strong>${Number(it.value).toLocaleString('en-US')}</strong>`)
                        .join(' · ')
                    } else if (w.chartType === 'metric_distribution' && Array.isArray(w.metrics)) {
                      body = w.metrics
                        .slice(0, 3)
                        .map((m: any) => `${m.label}: <strong>${Number(m.value).toLocaleString('en-US')}</strong>`)
                        .join('<br/>')
                    } else if (w.chartType === 'trend_line') {
                      body = `${lang === 'ar' ? 'التغير العام' : 'Overall Change'}: <strong>${w.changePct || '0%'}</strong>`
                    }
                    return `
                      <div style="padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px;color:#334155;">
                        <div style="font-weight:700;color:#0f172a;margin-bottom:4px;">${w.title}</div>
                        <div>${body}</div>
                      </div>`
                  })
                  .join('')}
              </div>
            </div>`
          : ''

      const insightsBlocksHtml = activeInsights
        .map((ins, idx) => {
          const cleanTitle = cleanMarkdownSymbols(ins.title)
          const parts = ins.description.split(
            /التوصية:|Recommendation:|Empfehlung:|Recomendación:|Raccomandazione:|Recommandation:|Рекомендация:|Öneri:/i
          )
          const findingRaw = cleanMarkdownSymbols(parts[0] || '')
          const recRaw = cleanMarkdownSymbols(parts[1] || '')
          const status = classifyInsightStatus(cleanTitle, findingRaw, lang, ins.severity)

          const bulletLines = findingRaw
            .split(/\s+-\s+|\.\s+(?=[أ-يA-Z‹])/)
            .map((s) => s.trim())
            .filter(Boolean)

          const bulletsHtml =
            bulletLines.length > 1
              ? `<ul style="margin:8px 0 0;padding-${dir === 'rtl' ? 'right' : 'left'}:18px;color:#334155;font-size:13.5px;line-height:1.75;">
                  ${bulletLines.map((line) => `<li style="margin-bottom:4px;">${line}</li>`).join('')}
                </ul>`
              : `<p style="margin:8px 0 0;color:#334155;font-size:13.5px;line-height:1.75;">${findingRaw}</p>`

          const recHtml = recRaw
            ? `<div style="margin-top:10px;padding:10px 14px;border-radius:8px;background:#f8fafc;border-${dir === 'rtl' ? 'right' : 'left'}:3px solid #2563eb;font-size:13px;color:#1e293b;">
                <strong style="color:#1d4ed8;">➤ ${t.recommendationLabel}:</strong> ${recRaw}
              </div>`
            : ''

          const dividerHtml =
            idx < activeInsights.length - 1
              ? `<div style="height:1px;background:linear-gradient(to right,transparent,#cbd5e1,transparent);margin:18px 0;"></div>`
              : ''

          return `
            <div style="padding:14px 16px;border-radius:12px;border:1px solid #e2e8f0;background:#ffffff;page-break-inside:avoid;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;background:#eff6ff;color:#1d4ed8;font-weight:700;font-size:12px;">
                    ${idx + 1}
                  </span>
                  <h3 style="margin:0;font-size:15px;font-weight:700;color:#0f172a;">
                    ${cleanTitle}
                  </h3>
                </div>
                <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:700;background:${status.badgeBg};color:${status.badgeColor};border:1px solid ${status.borderColor};">
                  <span style="width:7px;height:7px;border-radius:50%;background:${status.dotColor};display:inline-block;"></span>
                  ${status.label}
                </span>
              </div>
              ${bulletsHtml}
              ${recHtml}
            </div>
            ${dividerHtml}
          `
        })
        .join('')

      const printWindow = window.open('', '_blank', 'width=940,height=800')
      if (printWindow) {
        printWindow.document.write(`<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <title>${t.reportExecutiveTitle} - ${rep.fileName}</title>
  <style>
    @media print {
      body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    }
    body {
      font-family: 'Segoe UI', Tahoma, system-ui, -apple-system, Roboto, sans-serif;
      padding: 36px 42px;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.65;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #2563eb;
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .title-block h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
    }
    .title-block p {
      margin: 3px 0 0;
      font-size: 12px;
      color: #64748b;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      font-size: 12.5px;
      color: #334155;
      background: #f8fafc;
      padding: 14px 16px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      margin-bottom: 24px;
    }
    .meta-item strong {
      color: #0f172a;
      display: block;
      font-size: 11px;
      text-transform: uppercase;
      opacity: 0.7;
    }
    .footer {
      margin-top: 32px;
      padding-top: 12px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-block">
      <h1>${t.reportExecutiveTitle} — ${rep.fileName}</h1>
      <p>${rep.projectName} · ${formattedDate}</p>
    </div>
    ${logoHtml}
  </div>

  <div class="meta">
    <div class="meta-item">
      <strong>${t.reportProjectLabel}</strong>
      ${rep.projectName}
    </div>
    <div class="meta-item">
      <strong>${t.reportDatasetLabel}</strong>
      ${rep.fileName}
    </div>
    <div class="meta-item">
      <strong>${t.recordsLabel}</strong>
      ${actualRows.toLocaleString('en-US')}
    </div>
    <div class="meta-item">
      <strong>${t.dimensionsAnalyzed}</strong>
      ${rep.columnCount}
    </div>
  </div>

  ${kpisHtml}
  ${widgetsSummaryHtml}

  <div>
    ${insightsBlocksHtml}
  </div>

  <div class="footer">
    <span>InsightFlow AI Analytics · ${currentLangObj.nativeName}</span>
    <span>${formattedDate}</span>
  </div>

  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`)
        printWindow.document.close()
      }
    } finally {
      setDownloadingKey(null)
    }
  }

  const filteredReports =
    selectedProjectFilter === 'all'
      ? reports
      : reports.filter((r) => r.projectId === selectedProjectFilter)

  if (loading && reports.length === 0) {
    return (
      <div className="flex h-96 items-center justify-center">
        <p className="animate-pulse text-sm text-muted-foreground">{t.loadingAiReports}</p>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t.aiReportsTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.aiReportsSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {projects.length > 0 && (
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="h-10 rounded-xl border border-input bg-secondary/70 px-3.5 text-xs font-medium outline-none focus:border-primary"
            >
              <option value="all" className="bg-slate-900">
                {t.allProjectsFilter} ({reports.length})
              </option>
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900">
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <Link
            href="/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground shadow hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {t.analyzeNewFileBtn}
          </Link>
        </div>
      </div>

      {/* Reports & Recommendations List */}
      {filteredReports.length > 0 ? (
        <div className="flex flex-col gap-6">
          {filteredReports.map((rep) => {
            const itemKey = `${rep.projectId}-${rep.fileName}`
            const isDownloading = downloadingKey === itemKey
            const actualRows = resolveActualRowCount(rep)
            const resolvedList = resolveInsightsForLang(rep, lang, tokenDict, multiLangCache)
            const displayedInsights =
              resolvedList.length > 0
                ? resolvedList
                : [
                    {
                      title: `${t.reportDatasetLabel}: ${rep.fileName}`,
                      description: `${actualRows.toLocaleString('en-US')} ${t.recordsLabel} & ${rep.columnCount} ${t.dimensionsAnalyzed}.`,
                    },
                  ]

            return (
              <div
                key={itemKey}
                className="rounded-2xl border border-border bg-card/50 p-6 shadow-sm"
              >
                {/* Report Top Metadata */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                      <FileSpreadsheet className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-foreground">
                          {t.analysisReportPrefix} {rep.fileName}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                          <FolderKanban className="h-3 w-3" />
                          {rep.projectName}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {t.analysisCompleted}
                        </span>
                        <span>
                          - {actualRows.toLocaleString('en-US')} {t.recordsLabel}
                        </span>
                        <span>
                          - {rep.columnCount} {t.dimensionsAnalyzed}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />{' '}
                          {new Date(rep.uploadedAt).toLocaleDateString('en-GB')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => handleDownloadLocalizedReport(rep)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow hover:bg-primary/90 disabled:opacity-50"
                    >
                      {isDownloading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {isDownloading ? t.generatingReportBtn : t.downloadReportBtn}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadExcelExecutiveDashboard({
                          projectName: rep.projectName,
                          fileName: rep.fileName,
                          rowCount: actualRows,
                          columnCount: rep.columnCount,
                          lang,
                          insights: displayedInsights,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      {lang === 'ar' ? 'تصدير داشبورد Excel' : 'Export Excel Dashboard'}
                    </button>

                    <Link
                      href={`/projects/${rep.projectId}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-2 text-xs font-medium hover:bg-secondary/80"
                    >
                      {t.openInteractiveDash}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                {/* KPI Cards Summary */}
                {rep.smartKpis && rep.smartKpis.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {rep.smartKpis.slice(0, 4).map((k, kIdx) => (
                      <div
                        key={kIdx}
                        className="rounded-xl border border-border/80 bg-background/60 p-3.5"
                      >
                        <p className="text-[11px] text-muted-foreground">{k.title}</p>
                        <p dir="ltr" className="mt-1 text-xl font-bold text-foreground">
                          {k.value}
                        </p>
                        {k.change && (
                          <p
                            className={`mt-0.5 text-[11px] font-semibold ${
                              k.isNegative ? 'text-red-400' : 'text-emerald-400'
                            }`}
                          >
                            {k.change}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Insights & Actionable Recommendations Grid */}
                <div className="mt-5">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span>
                      {t.detailedFindingsTitle} ({displayedInsights.length})
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {displayedInsights.map((ins, iIdx) => {
                      const cleanTitle = cleanMarkdownSymbols(ins.title)
                      const parts = ins.description.split(
                        /التوصية:|Recommendation:|Empfehlung:|Recomendación:|Raccomandazione:|Recommandation:|Рекомендация:|Öneri:/i
                      )
                      const findingText = cleanMarkdownSymbols(parts[0] || '')
                      const recommendationText = cleanMarkdownSymbols(parts[1] || '')
                      const status = classifyInsightStatus(
                        cleanTitle,
                        findingText,
                        lang,
                        ins.severity
                      )

                      return (
                        <div
                          key={iIdx}
                          className="flex flex-col justify-between rounded-xl border border-border/80 bg-background/60 p-4 transition-colors hover:border-primary/40"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-bold text-foreground">{cleanTitle}</h3>
                              <span
                                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: status.badgeBg,
                                  color: status.badgeColor,
                                }}
                              >
                                {status.label}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                              {findingText}
                            </p>
                          </div>

                          {recommendationText && (
                            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                              <div>
                                <span className="font-bold text-amber-300">
                                  {t.recommendationLabel}:{' '}
                                </span>
                                <span>{recommendationText}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card/40 p-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <FileText className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold">{t.noStoredReportsTitle}</h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            {t.noStoredReportsDesc}
          </p>
          <Link
            href="/upload"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-xs font-medium hover:bg-secondary/80"
          >
            {t.uploadAndAnalyzeNow}
          </Link>
        </div>
      )}
    </div>
  )
}

export default function ReportsPage() {
  return (
    <DashboardShell activeItem="aiReports">
      <Suspense
        fallback={
          <div className="flex h-96 items-center justify-center text-sm text-muted-foreground">
            Loading...
          </div>
        }
      >
        <ReportsContent />
      </Suspense>
    </DashboardShell>
  )
}