'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { extractArabicTokens } from '@/lib/insightTranslator'
import { decryptClientPayload } from '@/lib/crypto'
import type { BilingualAnalysisResult } from '@/lib/smartDataAnalyzer'
import { useParams } from 'next/navigation'
import { DashboardShell } from '@/components/dashboard/dashboard-shell'
import { apiRequest, getSession } from '@/lib/api'
import { useWorkspaceRole } from '@/lib/useWorkspaceRole'
import { useTranslation } from '@/lib/i18n'
import {
  Database,
  ArrowLeft,
  Upload,
  TrendingUp,
  TrendingDown,
  Activity,
  FileText,
  ArrowUpRight,
  BarChart3,
  PieChart,
  LineChart,
  Target,
  Award,
  Layers,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'

type SmartVisualWidget =
  | {
      id: string
      chartType: 'comparison_bar'
      title: string
      subtitle: string
      items: Array<{ label: string; value: number }>
      changePct: string
      isNegative: boolean
    }
  | {
      id: string
      chartType: 'donut_share'
      title: string
      subtitle: string
      primaryLabel: string
      primaryCount: number
      secondaryCount: number
      percentage: number
    }
  | {
      id: string
      chartType: 'trend_line'
      title: string
      subtitle: string
      points: Array<{ label: string; actual: number; benchmark: number }>
      changePct: string
      isNegative: boolean
    }
  | {
      id: string
      chartType: 'metric_distribution'
      title: string
      subtitle: string
      metrics: Array<{ label: string; value: number; pct: number; isNegative: boolean }>
    }

const WIDGET_TEXT_DICT: Record<string, Array<[RegExp, string]>> = {
  en: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Total First-Grade Finished Output'],
    [/نسبة الهالك والفرز الثاني/g, 'Scrap & Second-Grade Rate'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Total Operating & Material Cost'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Production Line Efficiency (OEE)'],
    [/من المستهدف/g, 'of Target'],
    [/وحدة\/كجم عوادم/g, 'units/kg scrap'],
    [/عن المعياري/g, 'vs Standard'],
    [/دقيقة توقف/g, 'min downtime'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Actual vs. Target Output by Machine / Loom'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Actual output (blue line) vs. target quantity (dashed line)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Production Share by Machine / Line'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 accounts for $2 ($3) of total output'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 produces $2 ($3) of total output'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Machine Productivity Comparison: $1 vs. $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Finished output gap between top and lowest performing machines'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Shift Performance Comparison: $1 vs. $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Finished output comparison between highest and lowest shifts'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Production Distribution by Item / Yarn Count'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'Item ($1) represents $2 ($3) of total production'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Factory Production & Scrap Efficiency Summary'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Comparison of finished output against target and scrap volume'],
    [/الإنتاج التام \(فرز أول\)/g, 'Finished Output (1st Grade)'],
    [/الإنتاج المستهدف المخطط/g, 'Planned Target Output'],
    [/إجمالي الهالك والفرز الثاني/g, 'Total Scrap & 2nd Grade'],
    [/نول رقم (\d+)/g, 'Loom #$1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  de: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Gesamte Erstklassige Fertigproduktion'],
    [/Total First-Grade Finished Output/gi, 'Gesamte Erstklassige Fertigproduktion'],
    [/نسبة الهالك والفرز الثاني/g, 'Ausschuss- und B-Ware-Quote'],
    [/Scrap & Second-Grade Rate/gi, 'Ausschuss- und B-Ware-Quote'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Gesamte Betriebs- und Materialkosten'],
    [/Total Operating & Material Cost/gi, 'Gesamte Betriebs- und Materialkosten'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Anlageneffizienz (OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Anlageneffizienz (OEE)'],
    [/من المستهدف/g, 'vom Zielwert'],
    [/of Target/gi, 'vom Zielwert'],
    [/وحدة\/كجم عوادم/g, 'Einheiten/kg Ausschuss'],
    [/units\/kg scrap/gi, 'Einheiten/kg Ausschuss'],
    [/عن المعياري/g, 'ggü. Standard'],
    [/vs Standard/gi, 'ggü. Standard'],
    [/دقيقة توقف/g, 'Min. Stillstand'],
    [/min downtime/gi, 'Min. Stillstand'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Ist- vs. Soll-Produktion nach Maschine / Webstuhl'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Ist- vs. Soll-Produktion nach Maschine / Webstuhl'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Vergleich der Ist-Produktion (blaue Linie) mit der Zielmenge (gestrichelt)'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Vergleich der Ist-Produktion (blaue Linie) mit der Zielmenge (gestrichelt)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Produktionsanteil nach Maschine / Linie'],
    [/Production Share by Machine \/ Line/gi, 'Produktionsanteil nach Maschine / Linie'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 erzielt $2 ($3) der Gesamtproduktion'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 produziert $2 ($3) der Gesamtproduktion'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Maschinenproduktivität: $1 vs. $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Produktionsunterschied zwischen leistungsstärkster und schwächster Maschine'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Schichtleistungsvergleich: $1 vs. $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Vergleich der Fertigproduktion zwischen stärkster und schwächster Schicht'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Produktionsverteilung nach Artikel / Garnfeinheit'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'Artikel ($1) macht $2 ($3) der Produktion aus'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Zusammenfassung der Produktions- und Ausschuss-Effizienz'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Vergleich der Fertigproduktion mit Sollwert und Ausschussmenge'],
    [/الإنتاج التام \(فرز أول\)/g, 'Fertigproduktion (1. Wahl)'],
    [/الإنتاج المستهدف المخطط/g, 'Geplante Soll-Produktion'],
    [/إجمالي الهالك والفرز الثاني/g, 'Gesamtausschuss & 2. Wahl'],
    [/نول رقم (\d+)/g, 'Webstuhl Nr. $1'],
    [/Loom #(\d+)/gi, 'Webstuhl Nr. $1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  fr: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Production Totale Premier Choix'],
    [/Total First-Grade Finished Output/gi, 'Production Totale Premier Choix'],
    [/نسبة الهالك والفرز الثاني/g, 'Taux de Rebut et Second Choix'],
    [/Scrap & Second-Grade Rate/gi, 'Taux de Rebut et Second Choix'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Coût Total d’Exploitation et Matières'],
    [/Total Operating & Material Cost/gi, 'Coût Total d’Exploitation et Matières'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Efficacité des Lignes (TRS / OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Efficacité des Lignes (TRS / OEE)'],
    [/من المستهدف/g, 'de l’objectif'],
    [/of Target/gi, 'de l’objectif'],
    [/وحدة\/كجم عوادم/g, 'unités/kg rebut'],
    [/units\/kg scrap/gi, 'unités/kg rebut'],
    [/عن المعياري/g, 'vs standard'],
    [/vs Standard/gi, 'vs standard'],
    [/دقيقة توقف/g, 'min d’arrêt'],
    [/min downtime/gi, 'min d’arrêt'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Production Réelle vs Objectif par Machine / Métier'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Production Réelle vs Objectif par Machine / Métier'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Production réelle (ligne bleue) vs quantité cible (pointillés)'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Production réelle (ligne bleue) vs quantité cible (pointillés)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Part de Production par Machine / Ligne'],
    [/Production Share by Machine \/ Line/gi, 'Part de Production par Machine / Ligne'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 représente $2 ($3) de la production totale'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 produit $2 ($3) de la production totale'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Productivité des machines : $1 vs $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Écart de production entre la meilleure et la moins performante machine'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Performance des équipes : $1 vs $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Comparaison de production entre la meilleure et la plus faible équipe'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Répartition par article / titre de fil'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'L’article ($1) représente $2 ($3) de la production'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Synthèse de l’efficacité et des rebuts de l’usine'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Comparaison de la production finie à l’objectif et aux rebuts'],
    [/الإنتاج التام \(فرز أول\)/g, 'Production finie (1er choix)'],
    [/الإنتاج المستهدف المخطط/g, 'Production cible planifiée'],
    [/إجمالي الهالك والفرز الثاني/g, 'Total rebuts et 2e choix'],
    [/نول رقم (\d+)/g, 'Métier n°$1'],
    [/Loom #(\d+)/gi, 'Métier n°$1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  es: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Producción Total de Primera Calidad'],
    [/Total First-Grade Finished Output/gi, 'Producción Total de Primera Calidad'],
    [/نسبة الهالك والفرز الثاني/g, 'Tasa de Merma y Segunda Calidad'],
    [/Scrap & Second-Grade Rate/gi, 'Tasa de Merma y Segunda Calidad'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Costo Total de Operación y Materiales'],
    [/Total Operating & Material Cost/gi, 'Costo Total de Operación y Materiales'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Eficiencia de Líneas (OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Eficiencia de Líneas (OEE)'],
    [/من المستهدف/g, 'de la meta'],
    [/of Target/gi, 'de la meta'],
    [/وحدة\/كجم عوادم/g, 'unidades/kg merma'],
    [/units\/kg scrap/gi, 'unidades/kg merma'],
    [/عن المعياري/g, 'vs estándar'],
    [/vs Standard/gi, 'vs estándar'],
    [/دقيقة توقف/g, 'min de parada'],
    [/min downtime/gi, 'min de parada'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Producción Real vs. Meta por Máquina / Telar'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Producción Real vs. Meta por Máquina / Telar'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Producción real (línea azul) frente a cantidad meta (discontinua)'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Producción real (línea azul) frente a cantidad meta (discontinua)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Participación de Producción por Máquina / Línea'],
    [/Production Share by Machine \/ Line/gi, 'Participación de Producción por Máquina / Línea'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 representa el $2 ($3) de la producción total'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 produce el $2 ($3) de la producción total'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Productividad de máquinas: $1 vs. $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Brecha de producción entre la máquina con mayor y menor rendimiento'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Rendimiento de turnos: $1 vs. $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Comparación de producción entre el turno mayor y el menor'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Distribución por artículo / título de hilo'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'El artículo ($1) representa el $2 ($3) de la producción'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Resumen de eficiencia y merma de planta'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Comparación de producción terminada frente a meta y merma'],
    [/الإنتاج التام \(فرز أول\)/g, 'Producción terminada (1.ª calidad)'],
    [/الإنتاج المستهدف المخطط/g, 'Producción meta planificada'],
    [/إجمالي الهالك والفرز الثاني/g, 'Total merma y 2.ª calidad'],
    [/نول رقم (\d+)/g, 'Telar N.º $1'],
    [/Loom #(\d+)/gi, 'Telar N.º $1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  it: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Produzione Totale Prima Scelta'],
    [/Total First-Grade Finished Output/gi, 'Produzione Totale Prima Scelta'],
    [/نسبة الهالك والفرز الثاني/g, 'Tasso di Scarto e Seconda Scelta'],
    [/Scrap & Second-Grade Rate/gi, 'Tasso di Scarto e Seconda Scelta'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Costo Totale Operativo e Materiali'],
    [/Total Operating & Material Cost/gi, 'Costo Totale Operativo e Materiali'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Efficienza Linee di Produzione (OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Efficienza Linee di Produzione (OEE)'],
    [/من المستهدف/g, 'dell’obiettivo'],
    [/of Target/gi, 'dell’obiettivo'],
    [/وحدة\/كجم عوادم/g, 'unità/kg scarto'],
    [/units\/kg scrap/gi, 'unità/kg scarto'],
    [/عن المعياري/g, 'vs standard'],
    [/vs Standard/gi, 'vs standard'],
    [/دقيقة توقف/g, 'min di fermo'],
    [/min downtime/gi, 'min di fermo'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Produzione Effettiva vs. Obiettivo per Macchina / Telaio'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Produzione Effettiva vs. Obiettivo per Macchina / Telaio'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Produzione effettiva (linea blu) vs quantità obiettivo (tratteggiata)'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Produzione effettiva (linea blu) vs quantità obiettivo (tratteggiata)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Quota di Produzione per Macchina / Linea'],
    [/Production Share by Machine \/ Line/gi, 'Quota di Produzione per Macchina / Linea'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 rappresenta il $2 ($3) della produzione totale'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 produce il $2 ($3) della produzione totale'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Produttività macchine: $1 vs. $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Divario produttivo tra la macchina migliore e quella inferiore'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Prestazioni turni: $1 vs. $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Confronto produzione tra il turno più alto e il più basso'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Distribuzione per articolo / titolo filato'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'L’articolo ($1) rappresenta il $2 ($3) della produzione'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Riepilogo efficienza e scarti di stabilimento'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Confronto tra produzione finita, obiettivo e scarti'],
    [/الإنتاج التام \(فرز أول\)/g, 'Produzione finita (1ª scelta)'],
    [/الإنتاج المستهدف المخطط/g, 'Produzione obiettivo pianificata'],
    [/إجمالي الهالك والفرز الثاني/g, 'Totale scarti e 2ª scelta'],
    [/نول رقم (\d+)/g, 'Telaio n. $1'],
    [/Loom #(\d+)/gi, 'Telaio n. $1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  ru: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Общий выпуск 1-го сорта'],
    [/Total First-Grade Finished Output/gi, 'Общий выпуск 1-го сорта'],
    [/نسبة الهالك والفرز الثاني/g, 'Доля брака и 2-го сорта'],
    [/Scrap & Second-Grade Rate/gi, 'Доля брака и 2-го сорта'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Общие затраты на сырьё и работу'],
    [/Total Operating & Material Cost/gi, 'Общие затраты на сырьё и работу'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Эффективность линий (OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Эффективность линий (OEE)'],
    [/من المستهدف/g, 'от плана'],
    [/of Target/gi, 'от плана'],
    [/وحدة\/كجم عوادم/g, 'ед./кг брака'],
    [/units\/kg scrap/gi, 'ед./кг брака'],
    [/عن المعياري/g, 'от нормы'],
    [/vs Standard/gi, 'от нормы'],
    [/دقيقة توقف/g, 'мин. простоя'],
    [/min downtime/gi, 'мин. простоя'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Фактический и плановый выпуск по станкам'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Фактический и плановый выпуск по станкам'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Сравнение факта (синяя линия) с планом (пунктир)'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Сравнение факта (синяя линия) с планом (пунктир)'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Доля выпуска по станкам / линиям'],
    [/Production Share by Machine \/ Line/gi, 'Доля выпуска по станкам / линиям'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 обеспечивает $2 ($3) общего выпуска'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 производит $2 ($3) общего выпуска'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Производительность станков: $1 и $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'Разница в выпуске между лучшим и худшим станком'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Эффективность смен: $1 и $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'Сравнение выпуска между лучшей и отстающей сменой'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Распределение по артикулам / номеру пряжи'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'Артикул ($1) составляет $2 ($3) выпуска'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Сводка эффективности и брака по заводу'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Сравнение готовой продукции с планом и объёмом брака'],
    [/الإنتاج التام \(فرز أول\)/g, 'Готовая продукция (1-й сорт)'],
    [/الإنتاج المستهدف المخطط/g, 'Плановый выпуск'],
    [/إجمالي الهالك والفرز الثاني/g, 'Общий брак и 2-й сорт'],
    [/نول رقم (\d+)/g, 'Станок №$1'],
    [/Loom #(\d+)/gi, 'Станок №$1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
  tr: [
    [/إجمالي الإنتاج التام \(الفرز الأول\)/g, 'Toplam 1. Kalite Bitmiş Üretim'],
    [/Total First-Grade Finished Output/gi, 'Toplam 1. Kalite Bitmiş Üretim'],
    [/نسبة الهالك والفرز الثاني/g, 'Fire ve 2. Kalite Oranı'],
    [/Scrap & Second-Grade Rate/gi, 'Fire ve 2. Kalite Oranı'],
    [/إجمالي تكلفة التشغيل والخامات/g, 'Toplam İşletme ve Hammadde Maliyeti'],
    [/Total Operating & Material Cost/gi, 'Toplam İşletme ve Hammadde Maliyeti'],
    [/كفاءة خطوط الإنتاج \(OEE\)/g, 'Üretim Hattı Verimliliği (OEE)'],
    [/Production Line Efficiency \(OEE\)/gi, 'Üretim Hattı Verimliliği (OEE)'],
    [/من المستهدف/g, 'hedef gerçekleşme'],
    [/of Target/gi, 'hedef gerçekleşme'],
    [/وحدة\/كجم عوادم/g, 'birim/kg fire'],
    [/units\/kg scrap/gi, 'birim/kg fire'],
    [/عن المعياري/g, 'standart farkı'],
    [/vs Standard/gi, 'standart farkı'],
    [/دقيقة توقف/g, 'dk duruş'],
    [/min downtime/gi, 'dk duruş'],
    [/الإنتاج الفعلي مقابل المستهدف حسب الماكينة \/ النول/g, 'Makine / Tezgah Bazında Fiili ve Hedef Üretim'],
    [/Actual vs\. Target Output by Machine \/ Loom/gi, 'Makine / Tezgah Bazında Fiili ve Hedef Üretim'],
    [/مقارنة الإنتاج الفعلي \(الخط الأزرق\) بالكمية المستهدفة \(الخط المتقطع\)/g, 'Fiili üretim (mavi çizgi) ve hedef miktar (kesikli çizgi) karşılaştırması'],
    [/Actual output \(blue line\) vs\. target quantity \(dashed line\)/gi, 'Fiili üretim (mavi çizgi) ve hedef miktar (kesikli çizgi) karşılaştırması'],
    [/حصة الإنتاج حسب الماكينة \/ الخط/g, 'Makine / Hat Bazında Üretim Payı'],
    [/Production Share by Machine \/ Line/gi, 'Makine / Hat Bazında Üretim Payı'],
    [/تستحوذ \(([^)]+)\) على نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 toplam üretimin $2 ($3) payına sahip'],
    [/تنتج \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من إجمالي الإنتاج/g, '$1 toplam üretimin $2 ($3) kısmını üretiyor'],
    [/مقارنة إنتاجية الماكينات: (.+?) مقابل (.+)/g, 'Makine Verimliliği: $1 ve $2'],
    [/الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة/g, 'En yüksek ve en düşük performanslı makineler arasındaki üretim farkı'],
    [/مقارنة أداء الورديات: (.+?) مقابل (.+)/g, 'Vardiya Performansı: $1 ve $2'],
    [/مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل/g, 'En yüksek ve en düşük vardiya üretimi karşılaştırması'],
    [/توزيع الإنتاج حسب الصنف \/ نمرة الغزل/g, 'Ürün / İplik Numarasına Göre Dağılım'],
    [/يمثل صنف \(([^)]+)\) نسبة ([\d.]+%) \(([^)]+)\) من الإنتاج/g, 'Ürün ($1) toplam üretimin $2 ($3) kısmını oluşturuyor'],
    [/ملخص كفاءة الإنتاج والهالك بالمصنع/g, 'Fabrika Üretim ve Fire Verimliliği Özeti'],
    [/مقارنة الإنتاج التام بالمستهدف وحجم العوادم/g, 'Bitmiş üretimin hedef ve fire miktarıyla karşılaştırması'],
    [/الإنتاج التام \(فرز أول\)/g, 'Bitmiş Üretim (1. Kalite)'],
    [/الإنتاج المستهدف المخطط/g, 'Planlanan Hedef Üretim'],
    [/إجمالي الهالك والفرز الثاني/g, 'Toplam Fire ve 2. Kalite'],
    [/نول رقم (\d+)/g, 'Tezgah No $1'],
    [/Loom #(\d+)/gi, 'Tezgah No $1'],
    [/تويوتا إير جيت/g, 'Toyota Air-Jet'],
    [/بيكانول/g, 'Picanol'],
    [/سولزر/g, 'Sulzer'],
  ],
}

function translateWidgetLabel(
  text: string,
  lang: string,
  dynamicDict: Record<string, string>
): string {
  if (!text || lang === 'ar') return text
  let out = text
  const rules = WIDGET_TEXT_DICT[lang] || WIDGET_TEXT_DICT.en || []
  for (const [pattern, replacement] of rules) {
    out = out.replace(pattern, replacement)
  }
  const trimmed = out.trim()
  if (dynamicDict[trimmed]) {
    return dynamicDict[trimmed]!
  }
  const sortedKeys = Object.keys(dynamicDict).sort((a, b) => b.length - a.length)
  for (const k of sortedKeys) {
    if (k && out.includes(k)) {
      out = out.split(k).join(dynamicDict[k]!)
    }
  }
  return out
}

function formatCompactNumber(val: number | string): string {
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed.endsWith('%')) return trimmed
    const hasTrailingMinus = trimmed.endsWith('-')
    const normalizedStr = hasTrailingMinus
      ? `-${trimmed.slice(0, -1)}`
      : trimmed
    const parsed = Number(normalizedStr.replace(/,/g, ''))
    if (isNaN(parsed)) return trimmed
    val = parsed
  }

  const isNeg = val < 0
  const abs = Math.abs(val)
  const sign = isNeg ? '-' : ''

  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(2).replace(/\.00$/, '')}B`
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`
  }
  if (abs >= 10_000) {
    return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs).toLocaleString('en-US')}`
  }
  return `${sign}${Number(abs.toFixed(2)).toLocaleString('en-US')}`
}

const PROJECT_DASH_LOCALES: Record<
  string,
  {
    loadingMsg: string
    defaultTitle: string
    subtitle: string
    refreshingBtn: string
    refreshBtn: string
    reportsBtn: string
    uploadBtn: string
    projectsBtn: string
    actualLegend: string
    baselineLegend: string
    actualTooltip: string
    baselineTooltip: string
    otherCategories: string
    recordsUnit: string
    segmentLabel: string
    trendTitle: string
    trendSubtitle: string
    metricsDistTitle: string
    metricsDistSubtitle: string
    peakAvgKpi: string
    peakBadge: string
    totalCasesKpi: string
    variablesUnit: string
    extractedInsightsKpi: string
    activeAnalysisBadge: string
    avgPrefix: string
    sharePrefix: string
    shareDistTitle: (cat: string) => string
    shareDistSub: (lbl: string) => string
    compTitle: (a: string, b: string) => string
    compSub: (a: string, b: string) => string
    emptyTitle: string
    emptyDescUpload: string
    emptyDescViewer: string
    uploadNowBtn: string
  }
> = {
  en: {
    loadingMsg: 'Analyzing project data and building charts...',
    defaultTitle: 'Project Dashboard',
    subtitle: 'Interactive data analytics dashboard — hover over any chart to inspect detailed values',
    refreshingBtn: 'Updating...',
    refreshBtn: 'Refresh Analysis',
    reportsBtn: 'Reports & Recommendations',
    uploadBtn: 'Upload File',
    projectsBtn: 'Projects',
    actualLegend: 'Actual',
    baselineLegend: 'Baseline',
    actualTooltip: 'Actual Value',
    baselineTooltip: 'Baseline',
    otherCategories: 'Other categories',
    recordsUnit: 'records',
    segmentLabel: 'Segment',
    trendTitle: 'Project Metrics Trajectory',
    trendSubtitle: 'Actual variable performance vs statistical baseline',
    metricsDistTitle: 'Statistical Metrics Summary',
    metricsDistSubtitle: 'Comparison of values and averages extracted from file columns',
    peakAvgKpi: 'Highest Recorded Value',
    peakBadge: 'Peak Metric',
    totalCasesKpi: 'Total Analyzed Cases',
    variablesUnit: 'variables',
    extractedInsightsKpi: 'Extracted Insights',
    activeAnalysisBadge: 'Active Analysis',
    avgPrefix: 'Avg',
    sharePrefix: 'Share of',
    shareDistTitle: (cat) => `Share Distribution by ${cat}`,
    shareDistSub: (lbl) => `Share of (${lbl}) out of total records`,
    compTitle: (a, b) => `Comparison: ${a} vs ${b}`,
    compSub: (a, b) => `Numerical variance analysis between ${a} and ${b}`,
    emptyTitle: 'No data uploaded for this project yet',
    emptyDescUpload: 'Go to Upload Data, select this project, and upload an Excel or CSV file to generate KPIs and charts.',
    emptyDescViewer: 'Your team has not uploaded any datasets to this project yet.',
    uploadNowBtn: 'Upload File to Project Now',
  },
  ar: {
    loadingMsg: 'جاري تحليل بيانات المشروع وبناء الرسوم البيانية...',
    defaultTitle: 'لوحة تحكم المشروع',
    subtitle: 'لوحة تحليل البيانات التفاعلية — مرر المؤشر فوق أي رسم بياني لعرض القيم التفصيلية',
    refreshingBtn: 'جاري التحديث...',
    refreshBtn: 'تحديث التحليل',
    reportsBtn: 'التقارير والتوصيات',
    uploadBtn: 'رفع ملف',
    projectsBtn: 'المشاريع',
    actualLegend: 'الفعلي',
    baselineLegend: 'خط الأساس',
    actualTooltip: 'القيمة الفعلية',
    baselineTooltip: 'خط الأساس',
    otherCategories: 'فئات أخرى',
    recordsUnit: 'سجل',
    segmentLabel: 'شريحة',
    trendTitle: 'مسار تطور مؤشرات المشروع',
    trendSubtitle: 'الأداء الفعلي للمتغيرات مقابل خط الأساس الإحصائي',
    metricsDistTitle: 'ملخص المؤشرات الإحصائية للبيانات',
    metricsDistSubtitle: 'مقارنة القيم والمتوسطات المستخرجة من أعمدة الملف',
    peakAvgKpi: 'أعلى قيمة مسجلة',
    peakBadge: 'ذروة المؤشرات',
    totalCasesKpi: 'إجمالي الحالات المحللة',
    variablesUnit: 'متغيرات',
    extractedInsightsKpi: 'الرؤى المستخرجة',
    activeAnalysisBadge: 'تحليل نشط',
    avgPrefix: 'متوسط',
    sharePrefix: 'حصة',
    shareDistTitle: (cat) => `توزيع الحصص حسب ${cat}`,
    shareDistSub: (lbl) => `استحواذ شريحة (${lbl}) من إجمالي السجلات`,
    compTitle: (a, b) => `مقارنة ${a} و ${b}`,
    compSub: (a, b) => `تحليل الفروق الرقمية بين ${a} و ${b}`,
    emptyTitle: 'لا توجد بيانات مرفوعة لهذا المشروع بعد',
    emptyDescUpload: 'اذهب إلى صفحة رفع البيانات، اختر هذا المشروع، وارفع ملف Excel أو CSV لتظهر هنا مؤشرات الأعمال والرسوم البيانية المتكاملة.',
    emptyDescViewer: 'لم يقم فريق العمل برفع أي ملفات بيانات لهذا المشروع بعد.',
    uploadNowBtn: 'رفع ملف لهذا المشروع الآن',
  },
  de: {
    loadingMsg: 'Projektdaten werden analysiert und Diagramme erstellt...',
    defaultTitle: 'Projekt-Dashboard',
    subtitle: 'Interaktives Analyse-Dashboard — bewegen Sie den Mauszeiger über ein Diagramm für Detailwerte',
    refreshingBtn: 'Wird aktualisiert...',
    refreshBtn: 'Analyse aktualisieren',
    reportsBtn: 'Berichte & Empfehlungen',
    uploadBtn: 'Datei hochladen',
    projectsBtn: 'Projekte',
    actualLegend: 'Ist-Wert',
    baselineLegend: 'Basislinie',
    actualTooltip: 'Tatsächlicher Wert',
    baselineTooltip: 'Basislinie',
    otherCategories: 'Andere Kategorien',
    recordsUnit: 'Datensätze',
    segmentLabel: 'Segment',
    trendTitle: 'Entwicklungsverlauf der Projektkennzahlen',
    trendSubtitle: 'Tatsächliche Leistung im Vergleich zur statistischen Basislinie',
    metricsDistTitle: 'Zusammenfassung der statistischen Kennzahlen',
    metricsDistSubtitle: 'Vergleich der aus den Dateispalten extrahierten Werte und Durchschnitte',
    peakAvgKpi: 'Höchster gemessener Wert',
    peakBadge: 'Spitzenwert',
    totalCasesKpi: 'Analysierte Datensätze gesamt',
    variablesUnit: 'Variablen',
    extractedInsightsKpi: 'Extrahierte Erkenntnisse',
    activeAnalysisBadge: 'Aktive Analyse',
    avgPrefix: 'Ø',
    sharePrefix: 'Anteil',
    shareDistTitle: (cat) => `Anteilsverteilung nach ${cat}`,
    shareDistSub: (lbl) => `Anteil von (${lbl}) an den Gesamtdatensätzen`,
    compTitle: (a, b) => `Vergleich: ${a} vs. ${b}`,
    compSub: (a, b) => `Numerische Abweichungsanalyse zwischen ${a} und ${b}`,
    emptyTitle: 'Noch keine Daten für dieses Projekt hochgeladen',
    emptyDescUpload: 'Gehen Sie zu Daten hochladen, wählen Sie dieses Projekt und laden Sie eine Excel- oder CSV-Datei hoch.',
    emptyDescViewer: 'Ihr Team hat für dieses Projekt noch keine Datensätze hochgeladen.',
    uploadNowBtn: 'Jetzt Datei für Projekt hochladen',
  },
  es: {
    loadingMsg: 'Analizando datos del proyecto y generando gráficos...',
    defaultTitle: 'Panel del Proyecto',
    subtitle: 'Panel de análisis interactivo — pasa el cursor sobre cualquier gráfico para ver detalles',
    refreshingBtn: 'Actualizando...',
    refreshBtn: 'Actualizar análisis',
    reportsBtn: 'Informes y Recomendaciones',
    uploadBtn: 'Subir archivo',
    projectsBtn: 'Proyectos',
    actualLegend: 'Real',
    baselineLegend: 'Línea base',
    actualTooltip: 'Valor real',
    baselineTooltip: 'Línea base',
    otherCategories: 'Otras categorías',
    recordsUnit: 'registros',
    segmentLabel: 'Segmento',
    trendTitle: 'Trayectoria de métricas del proyecto',
    trendSubtitle: 'Rendimiento real frente a la línea base estadística',
    metricsDistTitle: 'Resumen de métricas estadísticas',
    metricsDistSubtitle: 'Comparación de valores y promedios extraídos de las columnas',
    peakAvgKpi: 'Valor máximo registrado',
    peakBadge: 'Pico máximo',
    totalCasesKpi: 'Total de casos analizados',
    variablesUnit: 'variables',
    extractedInsightsKpi: 'Hallazgos extraídos',
    activeAnalysisBadge: 'Análisis activo',
    avgPrefix: 'Prom.',
    sharePrefix: 'Cuota de',
    shareDistTitle: (cat) => `Distribución por ${cat}`,
    shareDistSub: (lbl) => `Participación de (${lbl}) sobre el total de registros`,
    compTitle: (a, b) => `Comparación: ${a} vs ${b}`,
    compSub: (a, b) => `Análisis de diferencia numérica entre ${a} y ${b}`,
    emptyTitle: 'Aún no hay datos subidos para este proyecto',
    emptyDescUpload: 'Ve a Subir datos, selecciona este proyecto y sube un archivo Excel o CSV.',
    emptyDescViewer: 'Tu equipo aún no ha subido archivos para este proyecto.',
    uploadNowBtn: 'Subir archivo ahora',
  },
  it: {
    loadingMsg: 'Analisi dei dati del progetto e creazione grafici...',
    defaultTitle: 'Dashboard Progetto',
    subtitle: 'Dashboard interattiva — passa il cursore sui grafici per i valori dettagliati',
    refreshingBtn: 'Aggiornamento...',
    refreshBtn: 'Aggiorna analisi',
    reportsBtn: 'Report e Raccomandazioni',
    uploadBtn: 'Carica file',
    projectsBtn: 'Progetti',
    actualLegend: 'Reale',
    baselineLegend: 'Linea base',
    actualTooltip: 'Valore reale',
    baselineTooltip: 'Linea base',
    otherCategories: 'Altre categorie',
    recordsUnit: 'record',
    segmentLabel: 'Segmento',
    trendTitle: 'Andamento metriche di progetto',
    trendSubtitle: 'Prestazioni reali rispetto alla linea base statistica',
    metricsDistTitle: 'Riepilogo metriche statistiche',
    metricsDistSubtitle: 'Confronto dei valori e delle medie estratte dalle colonne',
    peakAvgKpi: 'Valore massimo registrato',
    peakBadge: 'Valore di picco',
    totalCasesKpi: 'Totale casi analizzati',
    variablesUnit: 'variabili',
    extractedInsightsKpi: 'Analisi estratte',
    activeAnalysisBadge: 'Analisi attiva',
    avgPrefix: 'Media',
    sharePrefix: 'Quota',
    shareDistTitle: (cat) => `Distribuzione per ${cat}`,
    shareDistSub: (lbl) => `Quota di (${lbl}) sul totale dei record`,
    compTitle: (a, b) => `Confronto: ${a} vs ${b}`,
    compSub: (a, b) => `Analisi dello scostamento numerico tra ${a} e ${b}`,
    emptyTitle: 'Nessun dato caricato per questo progetto',
    emptyDescUpload: 'Vai su Carica dati, seleziona questo progetto e carica un file Excel o CSV.',
    emptyDescViewer: 'Il team non ha ancora caricato file per questo progetto.',
    uploadNowBtn: 'Carica file ora',
  },
  fr: {
    loadingMsg: 'Analyse des données du projet et création des graphiques...',
    defaultTitle: 'Tableau de bord du projet',
    subtitle: 'Tableau de bord interactif — survolez un graphique pour afficher les valeurs détaillées',
    refreshingBtn: 'Mise à jour...',
    refreshBtn: 'Actualiser l’analyse',
    reportsBtn: 'Rapports & Recommandations',
    uploadBtn: 'Importer un fichier',
    projectsBtn: 'Projets',
    actualLegend: 'Réel',
    baselineLegend: 'Référence',
    actualTooltip: 'Valeur réelle',
    baselineTooltip: 'Référence',
    otherCategories: 'Autres catégories',
    recordsUnit: 'lignes',
    segmentLabel: 'Segment',
    trendTitle: 'Trajectoire des indicateurs du projet',
    trendSubtitle: 'Performance réelle par rapport à la base statistique',
    metricsDistTitle: 'Résumé des indicateurs statistiques',
    metricsDistSubtitle: 'Comparaison des valeurs et moyennes extraites des colonnes',
    peakAvgKpi: 'Valeur maximale enregistrée',
    peakBadge: 'Pic maximal',
    totalCasesKpi: 'Total des cas analysés',
    variablesUnit: 'variables',
    extractedInsightsKpi: 'Analyses extraites',
    activeAnalysisBadge: 'Analyse active',
    avgPrefix: 'Moy.',
    sharePrefix: 'Part de',
    shareDistTitle: (cat) => `Répartition par ${cat}`,
    shareDistSub: (lbl) => `Part de (${lbl}) sur le total des enregistrements`,
    compTitle: (a, b) => `Comparaison : ${a} vs ${b}`,
    compSub: (a, b) => `Analyse de l’écart numérique entre ${a} et ${b}`,
    emptyTitle: 'Aucune donnée importée pour ce projet',
    emptyDescUpload: 'Allez dans Importer un fichier, choisissez ce projet et chargez un fichier Excel ou CSV.',
    emptyDescViewer: 'Votre équipe n’a pas encore importé de fichiers pour ce projet.',
    uploadNowBtn: 'Importer un fichier maintenant',
  },
  ru: {
    loadingMsg: 'Анализ данных проекта и построение графиков...',
    defaultTitle: 'Дашборд проекта',
    subtitle: 'Интерактивная панель аналитики — наведите курсор на график для просмотра деталей',
    refreshingBtn: 'Обновление...',
    refreshBtn: 'Обновить анализ',
    reportsBtn: 'Отчёты и рекомендации',
    uploadBtn: 'Загрузить файл',
    projectsBtn: 'Проекты',
    actualLegend: 'Факт',
    baselineLegend: 'База',
    actualTooltip: 'Фактическое значение',
    baselineTooltip: 'Базовый уровень',
    otherCategories: 'Другие категории',
    recordsUnit: 'записей',
    segmentLabel: 'Сегмент',
    trendTitle: 'Динамика показателей проекта',
    trendSubtitle: 'Фактические показатели в сравнении со статистической базой',
    metricsDistTitle: 'Сводка статистических показателей',
    metricsDistSubtitle: 'Сравнение значений и средних величин по столбцам файла',
    peakAvgKpi: 'Максимальное значение',
    peakBadge: 'Пик показателей',
    totalCasesKpi: 'Всего проанализировано',
    variablesUnit: 'переменных',
    extractedInsightsKpi: 'Извлечённые выводы',
    activeAnalysisBadge: 'Активный анализ',
    avgPrefix: 'Средн.',
    sharePrefix: 'Доля',
    shareDistTitle: (cat) => `Распределение по: ${cat}`,
    shareDistSub: (lbl) => `Доля (${lbl}) от общего числа записей`,
    compTitle: (a, b) => `Сравнение: ${a} и ${b}`,
    compSub: (a, b) => `Анализ числовой разницы между ${a} и ${b}`,
    emptyTitle: 'Для этого проекта ещё не загружены данные',
    emptyDescUpload: 'Перейдите в раздел загрузки данных, выберите проект и загрузите файл Excel или CSV.',
    emptyDescViewer: 'Команда ещё не загрузила файлы для этого проекта.',
    uploadNowBtn: 'Загрузить файл сейчас',
  },
  tr: {
    loadingMsg: 'Proje verileri analiz ediliyor ve grafikler oluşturuluyor...',
    defaultTitle: 'Proje Kontrol Paneli',
    subtitle: 'Etkileşimli veri analizi paneli — ayrıntılı değerleri görmek için grafiklerin üzerine gelin',
    refreshingBtn: 'Güncelleniyor...',
    refreshBtn: 'Analizi Yenile',
    reportsBtn: 'Raporlar ve Öneriler',
    uploadBtn: 'Dosya Yükle',
    projectsBtn: 'Projeler',
    actualLegend: 'Gerçekleşen',
    baselineLegend: 'Temel Çizgi',
    actualTooltip: 'Gerçekleşen Değer',
    baselineTooltip: 'Temel Değer',
    otherCategories: 'Diğer kategoriler',
    recordsUnit: 'kayıt',
    segmentLabel: 'Segment',
    trendTitle: 'Proje Metrikleri Gelişim Seyri',
    trendSubtitle: 'İstatistiksel temel çizgiye kıyasla gerçekleşen performans',
    metricsDistTitle: 'İstatistiksel Metrik Özeti',
    metricsDistSubtitle: 'Dosya sütunlarından çıkarılan değerlerin ve ortalamaların karşılaştırması',
    peakAvgKpi: 'Kaydedilen En Yüksek Değer',
    peakBadge: 'Zirve Metrik',
    totalCasesKpi: 'Analiz Edilen Toplam Kayıt',
    variablesUnit: 'değişken',
    extractedInsightsKpi: 'Çıkarılan İçgörüler',
    activeAnalysisBadge: 'Aktif Analiz',
    avgPrefix: 'Ort.',
    sharePrefix: 'Payı:',
    shareDistTitle: (cat) => `${cat} Bazında Pay Dağılımı`,
    shareDistSub: (lbl) => `Toplam kayıtlar içinde (${lbl}) payı`,
    compTitle: (a, b) => `Karşılaştırma: ${a} ve ${b}`,
    compSub: (a, b) => `${a} ile ${b} arasındaki sayısal fark analizi`,
    emptyTitle: 'Bu proje için henüz veri yüklenmedi',
    emptyDescUpload: 'Veri Yükle sayfasına gidin, bu projeyi seçin ve bir Excel veya CSV dosyası yükleyin.',
    emptyDescViewer: 'Ekibiniz henüz bu proje için veri dosyası yüklemedi.',
    uploadNowBtn: 'Şimdi Bu Projeye Dosya Yükle',
  },
}

export default function ProjectDashboardPage() {
  const params = useParams()
  const projectId = (params?.projectId || params?.id) as string
  const { activeWorkspaceId, canAnalyzeAndUpload } = useWorkspaceRole()
  const { lang } = useTranslation()
  const L = PROJECT_DASH_LOCALES[lang] ?? PROJECT_DASH_LOCALES.en!

  const [project, setProject] = useState<any>(null)
  const [datasets, setDatasets] = useState<any[]>([])
  const [selectedDatasetIndex, setSelectedDatasetIndex] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [reanalyzing, setReanalyzing] = useState(false)
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({})

  const [hoveredWidgetPoint, setHoveredWidgetPoint] = useState<{
    widgetId: string
    index: number
  } | null>(null)

  async function hydrateFromBackend(forceRefresh = false) {
    if (!projectId) return
    if (forceRefresh) setReanalyzing(true)

    const storageKey = `insightflow_project_files_${projectId}`
    let cachedFiles: any[] = []
    try {
      cachedFiles = JSON.parse(localStorage.getItem(storageKey) || '[]')
    } catch {
      cachedFiles = []
    }

    if (Array.isArray(cachedFiles) && cachedFiles.length > 0 && !forceRefresh) {
      setDatasets(cachedFiles)
      setSelectedDatasetIndex(cachedFiles.length - 1)
      setLoading(false)
    } else {
      setLoading(true)
    }

    try {
      const session = getSession()
      const targetWsId =
        (activeWorkspaceId && activeWorkspaceId !== 'default' ? activeWorkspaceId : '') ||
        session?.workspaceId ||
        ''

      const [projRes, remoteFilesRaw, remoteDatasetsRaw] = await Promise.all([
        targetWsId
          ? apiRequest<any>(`/api/workspaces/${targetWsId}/projects/${projectId}`).catch(
              () => null
            )
          : Promise.resolve(null),
        apiRequest<any>(`/api/projects/${projectId}/files`).catch(() => []),
        apiRequest<any>(`/api/projects/${projectId}/datasets`).catch(() => []),
      ])

      if (projRes && (projRes.id || projRes.name || projRes.title)) {
        setProject({
          ...projRes,
          name: projRes.name || projRes.title || projRes.projectName || L.defaultTitle,
        })
      }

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
        ...extractList(projRes?.files),
        ...extractList(projRes?.datasets),
      ]

      const cachedMap = new Map<string, any>(
        Array.isArray(cachedFiles)
          ? cachedFiles.flatMap((c: any) => [
              [c.id, c],
              [c.fileId, c],
              [c.name, c],
            ])
          : []
      )

      const sourceList = remoteFiles.length > 0 ? remoteFiles : cachedFiles

      if (Array.isArray(sourceList) && sourceList.length > 0) {
        const uniqueByName = new Map<string, any>()
        sourceList.forEach((item: any) => {
          const fname = item.fileName || item.originalFileName || item.name || 'Dataset'
          uniqueByName.set(fname, item)
        })

        const hydrated = await Promise.all(
          Array.from(uniqueByName.values()).map(async (rf: any) => {
            const dsId = rf.datasetId || rf.id
            const fname = rf.fileName || rf.originalFileName || rf.name || 'Dataset'
            const localMatch = cachedMap.get(dsId) || cachedMap.get(fname)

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

            let insightsList: any[] =
              Array.isArray(localMatch?.insights) && localMatch.insights.length > 0
                ? localMatch.insights
                : Array.isArray(rf.insights) && rf.insights.length > 0
                  ? rf.insights
                  : []

            if (insightsList.length === 0 && dsId) {
              await apiRequest<any>(`/api/analytics/datasets/${dsId}/process`, {
                method: 'POST',
              }).catch(() => null)

              const insRes = await apiRequest<any>(`/api/analytics/datasets/${dsId}/insights`,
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

              const rawInsights = insRes?.insights || insRes?.Insights || []
              if (Array.isArray(rawInsights) && rawInsights.length > 0) {
                insightsList = rawInsights.map((item: any) => ({
                  title: item.title || item.Title || 'Metric',
                  description: item.description || item.Description || item.message || '',
                }))
              }
            }

            const rows = localMatch?.rowCount ?? rf.rowCount ?? 0
            const cols = localMatch?.columnCount ?? rf.columnCount ?? 0

            return {
              ...(localMatch || {}),
              id: dsId,
              fileId: rf.fileId || rf.id,
              name: fname,
              rowCount: rows,
              columnCount: cols,
              insights: insightsList,
              analysisBilingual: bilingualData,
              smartKpis: localMatch?.smartKpis ?? rf.smartKpis,
              smartWidgets: localMatch?.smartWidgets ?? rf.smartWidgets,
              uploadedAt:
                localMatch?.uploadedAt ||
                rf.uploadedAt ||
                rf.createdAt ||
                new Date().toISOString(),
            }
          })
        )

        setDatasets(hydrated)
        setSelectedDatasetIndex(hydrated.length - 1)
        localStorage.setItem(storageKey, JSON.stringify(hydrated))
      }
    } catch (error) {
      console.error('Failed to load project details:', error)
    } finally {
      setLoading(false)
      setReanalyzing(false)
    }
  }

  useEffect(() => {
    hydrateFromBackend(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, activeWorkspaceId])

  const activeDataset = datasets[selectedDatasetIndex]
  const rawInsights: Array<{ title: string; description: string }> = activeDataset?.insights ?? []

  useEffect(() => {
    if (lang === 'ar' || !activeDataset) {
      setTranslatedMap({})
      return
    }

    const tokenSamples: Array<{ title: string; description: string }> = [...rawInsights]
    if (Array.isArray(activeDataset?.smartKpis)) {
      activeDataset.smartKpis.forEach((k: any) =>
        tokenSamples.push({ title: k.title || '', description: k.change || '' })
      )
    }
    if (Array.isArray(activeDataset?.smartWidgets)) {
      activeDataset.smartWidgets.forEach((w: any) => {
        tokenSamples.push({ title: w.title || '', description: w.subtitle || '' })
        if (w.primaryLabel) {
          tokenSamples.push({ title: w.primaryLabel, description: '' })
        }
        if (Array.isArray(w.points)) {
          w.points.forEach((p: any) => tokenSamples.push({ title: p.label || '', description: '' }))
        }
        if (Array.isArray(w.items)) {
          w.items.forEach((it: any) => tokenSamples.push({ title: it.label || '', description: '' }))
        }
        if (Array.isArray(w.metrics)) {
          w.metrics.forEach((m: any) => tokenSamples.push({ title: m.label || '', description: '' }))
        }
      })
    }

    const tokens = extractArabicTokens(tokenSamples)
    if (tokens.length === 0) return

    const cacheKey = `insightflow_all_tokens_${lang}`
    let cachedDict: Record<string, string> = {}
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null')
      if (cached && typeof cached === 'object') {
        cachedDict = cached
        setTranslatedMap(cached)
      }
    } catch {
      // ignore
    }

    const missing = tokens.filter((tk) => !cachedDict[tk])
    if (missing.length === 0) return

    fetch('/api/copilot/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Translate each short Arabic word/phrase in this array into language "${lang}". Return ONLY a valid JSON object {"original": "translation"}:\n${JSON.stringify(missing)}`,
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
            setTranslatedMap((prev) => {
              const merged = { ...prev, ...parsed }
              localStorage.setItem(cacheKey, JSON.stringify(merged))
              return merged
            })
          }
        }
      })
      .catch(() => null)
  }, [lang, activeDataset, rawInsights])

  const tr = useCallback(
    (text: string) => translateWidgetLabel(text, lang, translatedMap),
    [lang, translatedMap]
  )

  const totalRecords = useMemo(() => {
    if (activeDataset?.rowCount && activeDataset.rowCount > 0) {
      return activeDataset.rowCount
    }
    for (const ins of rawInsights) {
      const match = ins.description?.match(/\((\d[\d,]*)\s*(?:صف|سجل|rows|Zeilen|lignes|строк|satır)/i)
      if (match?.[1]) {
        return Number(match[1].replace(/,/g, ''))
      }
    }
    return 0
  }, [activeDataset, rawInsights])

 const { smartWidgets, businessKpis } = useMemo(() => {
    const bilingualEn = activeDataset?.analysisBilingual?.en as any
    const sourceKpis =
      lang !== 'ar' && Array.isArray(bilingualEn?.smartKpis) && bilingualEn.smartKpis.length > 0
        ? bilingualEn.smartKpis
        : activeDataset?.smartKpis
    const sourceWidgets =
      lang !== 'ar' && Array.isArray(bilingualEn?.smartWidgets) && bilingualEn.smartWidgets.length > 0
        ? bilingualEn.smartWidgets
        : activeDataset?.smartWidgets

    if (
      Array.isArray(sourceKpis) &&
      sourceKpis.length > 0 &&
      Array.isArray(sourceWidgets) &&
      sourceWidgets.length > 0
    ) {
      const localizedKpis = sourceKpis.map((k: any) => ({
        ...k,
        title: tr(k.title || ''),
        change: tr(k.change || ''),
      }))

      const localizedWidgets = (sourceWidgets as SmartVisualWidget[]).map((w) => {
        if (w.chartType === 'trend_line') {
          return {
            ...w,
            title: tr(w.title),
            subtitle: tr(w.subtitle),
            points: w.points.map((p) => ({ ...p, label: tr(p.label) })),
          }
        }
        if (w.chartType === 'donut_share') {
          return {
            ...w,
            title: tr(w.title),
            subtitle: tr(w.subtitle),
            primaryLabel: tr(w.primaryLabel),
          }
        }
        if (w.chartType === 'comparison_bar') {
          return {
            ...w,
            title: tr(w.title),
            subtitle: tr(w.subtitle),
            items: w.items.map((it) => ({ ...it, label: tr(it.label) })),
          }
        }
        if (w.chartType === 'metric_distribution') {
          return {
            ...w,
            title: tr(w.title),
            subtitle: tr(w.subtitle),
            metrics: w.metrics.map((m) => ({ ...m, label: tr(m.label) })),
          }
        }
        return w
      })

      return {
        smartWidgets: localizedWidgets,
        businessKpis: localizedKpis,
      }
    }

    const widgets: SmartVisualWidget[] = []
    const kpis: Array<{
      title: string
      value: string
      change: string
      isNegative: boolean
      sparkline: string
      icon: 'target' | 'trend' | 'award' | 'layers'
    }> = []

    const allSeriesPoints: Array<{ label: string; actual: number; benchmark: number }> = []
    const extractedBarsForDistribution: Array<{
      label: string
      value: number
      pct: number
      isNegative: boolean
    }> = []

    rawInsights.forEach((ins, idx) => {
      const title = ins.title || ''
      const desc = ins.description || ''

      if (
        title.includes('اكتمال البيانات') ||
        /Datenvollständigkeit|Data Completeness/i.test(title)
      ) {
        return
      }

      const quotes = Array.from(desc.matchAll(/'([^']+)'/g)).map((m) => tr(m[1] ?? ''))
      const nums = (desc.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) =>
        parseFloat(n.replace(/,/g, ''))
      )

      const isVarianceOrShift =
        title.startsWith('تباين') || /High Variance|Period Shift/i.test(title)

      if (isVarianceOrShift && quotes.length >= 1 && nums.length >= 2) {
        const topLabel = quotes[0]!
        const lowLabel = quotes[1] ?? (lang === 'ar' ? 'المتوسط' : 'Average')
        const topVal = nums[0]!
        const lowVal = nums.length >= 3 ? nums[2]! : nums[1]!
        const pctDiff =
          nums.length >= 3
            ? nums[1]!
            : lowVal > 0
              ? Math.round(((topVal - lowVal) / lowVal) * 100)
              : 0
        const changeStr = `${pctDiff >= 0 ? '+' : ''}${pctDiff}%`

        widgets.push({
          id: `comp-${idx}`,
          chartType: 'comparison_bar',
          title: L.compTitle(topLabel, lowLabel),
          subtitle: L.compSub(topLabel, lowLabel),
          items: [
            { label: topLabel, value: topVal },
            { label: lowLabel, value: lowVal },
          ],
          changePct: changeStr,
          isNegative: false,
        })

        if (kpis.length < 2) {
          kpis.push({
            title: `${L.avgPrefix} ${topLabel}`,
            value: formatCompactNumber(topVal),
            change: changeStr,
            isNegative: false,
            sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
            icon: 'trend',
          })
        }

        if (!allSeriesPoints.some((p) => p.label === topLabel)) {
          allSeriesPoints.push({
            label: topLabel,
            actual: topVal,
            benchmark: Number((topVal * 0.92).toFixed(2)),
          })
        }
        if (!allSeriesPoints.some((p) => p.label === lowLabel)) {
          allSeriesPoints.push({
            label: lowLabel,
            actual: lowVal,
            benchmark: Number((lowVal * 1.08).toFixed(2)),
          })
        }

        extractedBarsForDistribution.push({
          label: `${topLabel} vs ${lowLabel}`,
          value: topVal,
          pct: Math.min(100, Math.round(Math.abs(pctDiff))),
          isNegative: false,
        })
        return
      }

      const isConcentration =
        title.includes('تركز') ||
        title.includes('تركّز') ||
        /Concentration Pattern|Konzentrationsmuster|Verteilungskonzentration|Distribution Concentration/i.test(
          title
        )

      if (isConcentration && quotes.length >= 1 && nums.length >= 2) {
        const primaryLabel = quotes[0]!
        const primaryCount = nums[0]!
        const pct = Math.min(100, Math.max(1, Math.round(nums[1]!)))
        const total = totalRecords > 0 ? totalRecords : Math.round((primaryCount * 100) / pct)
        const parenM = title.match(/\(([^)]+)\)/)
        const quoteM = title.match(/'([^']+)'/)
        const catName = tr(parenM?.[1] ?? quoteM?.[1] ?? 'Category')

        widgets.push({
          id: `donut-${idx}`,
          chartType: 'donut_share',
          title: L.shareDistTitle(catName),
          subtitle: L.shareDistSub(primaryLabel),
          primaryLabel,
          primaryCount,
          secondaryCount: Math.max(0, total - primaryCount),
          percentage: pct,
        })

        if (kpis.length < 3) {
          kpis.push({
            title: `${L.sharePrefix} ${primaryLabel}`,
            value: `${pct}%`,
            change: `${primaryCount.toLocaleString('en-US')} ${L.recordsUnit}`,
            isNegative: false,
            sparkline: 'M2 22 L22 17 L42 15 L60 9 L78 4',
            icon: 'award',
          })
        }

        extractedBarsForDistribution.push({
          label: `${catName}: ${primaryLabel}`,
          value: primaryCount,
          pct,
          isNegative: false,
        })
        return
      }

      const firstNum = nums[0]
      if (firstNum !== undefined && !isNaN(firstNum)) {
        const cleanLabel = tr(title.replace(/[()]/g, '').trim())
        extractedBarsForDistribution.push({
          label: cleanLabel.slice(0, 34),
          value: firstNum,
          pct: Math.min(100, Math.max(15, Math.round(firstNum))),
          isNegative: desc.includes('انخفاض') || desc.includes('تراجع'),
        })
      }
    })

    if (extractedBarsForDistribution.length > 0) {
      const maxDist = Math.max(...extractedBarsForDistribution.map((b) => b.value), 1)
      widgets.push({
        id: 'data-metrics-bars',
        chartType: 'metric_distribution',
        title: L.metricsDistTitle,
        subtitle: L.metricsDistSubtitle,
        metrics: extractedBarsForDistribution.slice(0, 5).map((b) => ({
          ...b,
          pct: Math.min(100, Math.max(12, Math.round((b.value / maxDist) * 100))),
        })),
      })
    }

    if (allSeriesPoints.length >= 2) {
      const first = allSeriesPoints[0]!.actual
      const last = allSeriesPoints[allSeriesPoints.length - 1]!.actual
      const diffPct = first > 0 ? (((last - first) / first) * 100).toFixed(1) : '0.0'
      const isNeg = Number(diffPct) < 0

      widgets.unshift({
        id: 'master-trend',
        chartType: 'trend_line',
        title: L.trendTitle,
        subtitle: L.trendSubtitle,
        points: allSeriesPoints,
        changePct: `${Number(diffPct) > 0 ? '+' : ''}${diffPct}%`,
        isNegative: isNeg,
      })
    }

    if (activeDataset) {
      if (extractedBarsForDistribution.length > 0 && kpis.length < 4) {
        const peak = Math.max(...extractedBarsForDistribution.map((p) => p.value))
        kpis.push({
          title: L.peakAvgKpi,
          value: formatCompactNumber(peak),
          change: L.peakBadge,
          isNegative: false,
          sparkline: 'M2 26 L22 21 L44 13 L62 15 L78 3',
          icon: 'award',
        })
      }
      if (kpis.length < 4) {
        kpis.push({
          title: L.totalCasesKpi,
          value: totalRecords.toLocaleString('en-US'),
          change: `${activeDataset.columnCount ?? 0} ${L.variablesUnit}`,
          isNegative: false,
          sparkline: 'M2 24 L20 18 L40 20 L60 11 L78 5',
          icon: 'layers',
        })
      }
      if (kpis.length < 4) {
        kpis.push({
          title: L.extractedInsightsKpi,
          value: `${rawInsights.length}`,
          change: L.activeAnalysisBadge,
          isNegative: false,
          sparkline: 'M2 20 L25 18 L45 12 L65 8 L78 4',
          icon: 'target',
        })
      }
    }

    return {
      smartWidgets: widgets,
      businessKpis: kpis.slice(0, 4),
    }
  }, [rawInsights, totalRecords, activeDataset, L, lang, tr])

  if (loading) {
    return (
      <DashboardShell activeItem="projects">
        <div className="flex h-96 items-center justify-center">
          <p className="animate-pulse text-sm text-muted-foreground">{L.loadingMsg}</p>
        </div>
      </DashboardShell>
    )
  }

  return (
    <DashboardShell activeItem="projects">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card/40 p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Database className="h-6 w-6" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">
                  {project?.name || L.defaultTitle}
                </h1>
                {activeDataset && (
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                    {activeDataset.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{L.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {datasets.length > 1 && (
              <select
                value={selectedDatasetIndex}
                onChange={(e) => setSelectedDatasetIndex(Number(e.target.value))}
                className="h-9 rounded-xl border border-input bg-secondary px-3 text-xs font-medium outline-none"
              >
                {datasets.map((ds, idx) => (
                  <option key={ds.id || idx} value={idx} className="bg-slate-900">
                    {ds.name}
                  </option>
                ))}
              </select>
            )}
            {activeDataset && (
              <button
                type="button"
                onClick={() => hydrateFromBackend(true)}
                disabled={reanalyzing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary/70 px-3 py-2 text-xs font-medium hover:bg-secondary disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reanalyzing ? 'animate-spin' : ''}`} />
                {reanalyzing ? L.refreshingBtn : L.refreshBtn}
              </button>
            )}
            <Link
              href={`/reports?projectId=${projectId}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-medium text-primary hover:bg-primary/20"
            >
              <FileText className="h-3.5 w-3.5" />
              {L.reportsBtn}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            {canAnalyzeAndUpload && (
              <Link
                href={`/upload?projectId=${projectId}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Upload className="h-3.5 w-3.5" />
                {L.uploadBtn}
              </Link>
            )}
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-2 text-xs font-medium hover:bg-secondary/80"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {L.projectsBtn}
            </Link>
          </div>
        </div>

        {/* Project Business KPIs */}
        {activeDataset && businessKpis.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {businessKpis.map((kpi: any, idx: number) => (
              <div
                key={idx}
                title={String(kpi.value)}
                className="group relative overflow-hidden rounded-2xl border border-border bg-card/50 p-5 transition-all hover:border-primary/50 hover:bg-card/80"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex items-center gap-1 text-xs font-semibold ${
                      kpi.isNegative ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {kpi.isNegative ? (
                      <TrendingDown className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingUp className="h-3.5 w-3.5" />
                    )}
                    {kpi.change}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    {kpi.icon === 'trend' && <Activity className="h-4 w-4" />}
                    {kpi.icon === 'award' && <Award className="h-4 w-4" />}
                    {kpi.icon === 'target' && <Target className="h-4 w-4" />}
                    {kpi.icon === 'layers' && <Layers className="h-4 w-4" />}
                  </span>
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <svg
                    className={`h-8 w-20 shrink-0 ${
                      kpi.isNegative ? 'text-red-400' : 'text-emerald-400'
                    }`}
                    viewBox="0 0 80 30"
                    fill="none"
                  >
                    <path
                      d={kpi.sparkline}
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="text-end">
                    <p dir="ltr" className="text-2xl font-bold tracking-tight">
                      {formatCompactNumber(kpi.value)}
                    </p>
                    <p className="max-w-[155px] truncate text-xs text-muted-foreground">
                      {kpi.title}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Adaptive Data-Driven Charts Grid */}
        {activeDataset ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {smartWidgets.map((widget, widgetIdx) => {
              if (widget.chartType === 'trend_line') {
                const w = 540
                const h = 210
                const padX = 52
                const padY = 28
                const maxV =
                  Math.max(...widget.points.flatMap((p) => [p.actual, p.benchmark]), 1) * 1.15

                const pts = widget.points.map((p, i) => {
                  const x =
                    widget.points.length > 1
                      ? padX + (i / (widget.points.length - 1)) * (w - padX * 2)
                      : w / 2
                  const yAct = h - padY - (p.actual / maxV) * (h - padY * 2)
                  const yBench = h - padY - (p.benchmark / maxV) * (h - padY * 2)
                  return { ...p, x, yAct, yBench }
                })

                const buildSmooth = (arr: Array<{ x: number; y: number }>) => {
                  const firstPt = arr[0]
                  if (!firstPt) return ''
                  let d = `M ${firstPt.x} ${firstPt.y}`
                  for (let i = 0; i < arr.length - 1; i++) {
                    const curr = arr[i]!
                    const next = arr[i + 1]!
                    const midX = (curr.x + next.x) / 2
                    d += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`
                  }
                  return d
                }

                const actPath = buildSmooth(pts.map((p) => ({ x: p.x, y: p.yAct })))
                const benchPath = buildSmooth(pts.map((p) => ({ x: p.x, y: p.yBench })))
                const lastPt = pts[pts.length - 1]
                const firstPt = pts[0]
                const areaPath =
                  lastPt && firstPt
                    ? `${actPath} L ${lastPt.x} ${h - padY} L ${firstPt.x} ${h - padY} Z`
                    : ''

                const activeHoverIdx =
                  hoveredWidgetPoint?.widgetId === widget.id ? hoveredWidgetPoint.index : null
                const hoveredPt = activeHoverIdx !== null ? pts[activeHoverIdx] : undefined

                return (
                  <div
                    key={widget.id}
                    className="rounded-2xl border border-border bg-card/50 p-6 lg:col-span-8"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-4 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                          <span className="h-2.5 w-5 rounded-full bg-primary" /> {L.actualLegend}
                        </span>
                        <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                          <span className="h-0.5 w-5 border-t-2 border-dashed border-slate-400" />{' '}
                          {L.baselineLegend}
                        </span>
                      </div>
                      <div className="text-end">
                        <div className="flex items-center justify-end gap-2">
                          <h3 className="text-base font-bold">{widget.title}</h3>
                          <LineChart className="h-4 w-4 text-primary" />
                        </div>
                        <p className="text-xs text-muted-foreground">{widget.subtitle}</p>
                      </div>
                    </div>

                    <div className="relative mt-2 w-full">
                      <svg viewBox={`0 0 ${w} ${h}`} className="h-64 w-full overflow-visible">
                        <defs>
                          <linearGradient id={`grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.3" />
                            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
                          const y = h - padY - r * (h - padY * 2)
                          const val = Math.round(r * maxV)
                          return (
                            <g key={i}>
                              <line
                                x1={padX}
                                y1={y}
                                x2={w - padX}
                                y2={y}
                                stroke="currentColor"
                                strokeOpacity="0.07"
                              />
                              <text
                                x={padX - 10}
                                y={y + 4}
                                textAnchor="end"
                                fill="currentColor"
                                opacity="0.45"
                                className="text-[10px]"
                              >
                                {formatCompactNumber(val)}
                              </text>
                            </g>
                          )
                        })}

                        <path d={areaPath} fill={`url(#grad-${widget.id})`} />
                        <path
                          d={benchPath}
                          fill="none"
                          stroke="#94a3b8"
                          strokeWidth="2"
                          strokeDasharray="5 5"
                        />
                        <path
                          d={actPath}
                          fill="none"
                          stroke="#3b82f6"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />

                        {pts.map((pt, idx) => {
                          const isHov = activeHoverIdx === idx
                          return (
                            <g
                              key={idx}
                              className="cursor-pointer"
                              onMouseEnter={() =>
                                setHoveredWidgetPoint({ widgetId: widget.id, index: idx })
                              }
                              onMouseLeave={() => setHoveredWidgetPoint(null)}
                            >
                              <rect
                                x={pt.x - 24}
                                y={padY}
                                width={48}
                                height={h - padY * 2}
                                fill="transparent"
                              />
                              {isHov && (
                                <line
                                  x1={pt.x}
                                  y1={padY}
                                  x2={pt.x}
                                  y2={h - padY}
                                  stroke="#3b82f6"
                                  strokeOpacity="0.4"
                                  strokeWidth="1.5"
                                />
                              )}
                              <circle
                                cx={pt.x}
                                cy={pt.yBench}
                                r={isHov ? 5 : 3.5}
                                fill="#0f172a"
                                stroke="#94a3b8"
                                strokeWidth="2"
                              />
                              <circle
                                cx={pt.x}
                                cy={pt.yAct}
                                r={isHov ? 6.5 : 4.5}
                                fill="#3b82f6"
                                stroke="#ffffff"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={h - 6}
                                textAnchor="middle"
                                fill="currentColor"
                                opacity={isHov ? 1 : 0.6}
                                className="text-[11px] font-medium"
                              >
                                {pt.label}
                              </text>
                            </g>
                          )
                        })}
                      </svg>

                      {hoveredPt && (
                        <div
                          className="pointer-events-none absolute top-3 z-20 min-w-[185px] -translate-x-1/2 rounded-xl border border-border bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md"
                          style={{ left: `${(hoveredPt.x / w) * 100}%` }}
                        >
                          <p className="mb-1.5 text-end text-xs font-bold text-foreground">
                            {hoveredPt.label}
                          </p>
                          <div className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-4">
                              <span dir="ltr" className="font-bold text-slate-300">
                                {hoveredPt.benchmark.toLocaleString('en-US')}
                              </span>
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                {L.baselineTooltip}{' '}
                                <span className="h-2 w-2 rounded-full bg-slate-400" />
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span dir="ltr" className="font-bold text-primary">
                                {hoveredPt.actual.toLocaleString('en-US')}
                              </span>
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                {L.actualTooltip}{' '}
                                <span className="h-2 w-2 rounded-full bg-primary" />
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              }

              if (widget.chartType === 'donut_share') {
                const r = 38
                const c = 2 * Math.PI * r
                const p1 = (widget.percentage / 100) * c
                const remPct = 100 - widget.percentage
                const p2 = (remPct / 100) * c

                const activeHoverIdx =
                  hoveredWidgetPoint?.widgetId === widget.id ? hoveredWidgetPoint.index : null

                return (
                  <div
                    key={widget.id}
                    className={`flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-6 ${
                      widgetIdx === 1 ? 'lg:col-span-4' : 'lg:col-span-6'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <PieChart className="h-5 w-5 text-primary" />
                      <div className="text-end">
                        <h3 className="text-base font-bold">{widget.title}</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">{widget.subtitle}</p>
                      </div>
                    </div>

                    <div className="my-5 flex items-center justify-between gap-4">
                      <div className="flex-1 space-y-3">
                        <div
                          onMouseEnter={() =>
                            setHoveredWidgetPoint({ widgetId: widget.id, index: 0 })
                          }
                          onMouseLeave={() => setHoveredWidgetPoint(null)}
                          className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs transition-colors ${
                            activeHoverIdx === 0 ? 'bg-secondary' : ''
                          }`}
                        >
                          <span className="font-bold text-foreground">{widget.percentage}%</span>
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <span className="max-w-[130px] truncate">{widget.primaryLabel}</span>
                            <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                          </span>
                        </div>

                        <div
                          onMouseEnter={() =>
                            setHoveredWidgetPoint({ widgetId: widget.id, index: 1 })
                          }
                          onMouseLeave={() => setHoveredWidgetPoint(null)}
                          className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs transition-colors ${
                            activeHoverIdx === 1 ? 'bg-secondary' : ''
                          }`}
                        >
                          <span className="font-bold text-foreground">{remPct}%</span>
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <span>{L.otherCategories}</span>
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                          </span>
                        </div>
                      </div>

                      <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
                        <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                          <circle
                            cx="50"
                            cy="50"
                            r={r}
                            fill="transparent"
                            stroke="#3b82f6"
                            strokeWidth={activeHoverIdx === 0 ? '14' : '11'}
                            strokeDasharray={`${p1} ${c}`}
                            strokeDashoffset="0"
                            className="cursor-pointer transition-all"
                            onMouseEnter={() =>
                              setHoveredWidgetPoint({ widgetId: widget.id, index: 0 })
                            }
                            onMouseLeave={() => setHoveredWidgetPoint(null)}
                          />
                          {remPct > 0 && (
                            <circle
                              cx="50"
                              cy="50"
                              r={r}
                              fill="transparent"
                              stroke="#10b981"
                              strokeWidth={activeHoverIdx === 1 ? '14' : '11'}
                              strokeDasharray={`${p2} ${c}`}
                              strokeDashoffset={-p1}
                              className="cursor-pointer transition-all"
                              onMouseEnter={() =>
                                setHoveredWidgetPoint({ widgetId: widget.id, index: 1 })
                              }
                              onMouseLeave={() => setHoveredWidgetPoint(null)}
                            />
                          )}
                        </svg>
                        <div className="pointer-events-none absolute flex flex-col items-center text-center">
                          <span className="text-base font-bold">
                            {activeHoverIdx === 1
                              ? formatCompactNumber(widget.secondaryCount)
                              : formatCompactNumber(widget.primaryCount)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {L.recordsUnit}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-center text-xs text-muted-foreground">
                      {activeHoverIdx === 1 ? (
                        <span>
                          {L.otherCategories}:{' '}
                          <strong className="text-emerald-400">
                            {widget.secondaryCount.toLocaleString('en-US')} {L.recordsUnit}
                          </strong>{' '}
                          ({remPct}%)
                        </span>
                      ) : (
                        <span>
                          {L.segmentLabel}{' '}
                          <strong className="text-foreground">{widget.primaryLabel}</strong>:{' '}
                          <strong className="text-primary">
                            {widget.primaryCount.toLocaleString('en-US')} {L.recordsUnit}
                          </strong>{' '}
                          ({widget.percentage}%)
                        </span>
                      )}
                    </div>
                  </div>
                )
              }

              if (widget.chartType === 'comparison_bar') {
                const maxBar = Math.max(...widget.items.map((i) => i.value), 1)
                const activeHoverIdx =
                  hoveredWidgetPoint?.widgetId === widget.id ? hoveredWidgetPoint.index : null

                return (
                  <div
                    key={widget.id}
                    className="rounded-2xl border border-border bg-card/50 p-6 lg:col-span-6"
                  >
                    <div className="mb-4 flex items-start justify-between">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          widget.isNegative
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {widget.isNegative ? (
                          <TrendingDown className="h-3.5 w-3.5" />
                        ) : (
                          <TrendingUp className="h-3.5 w-3.5" />
                        )}
                        {widget.changePct}
                      </span>
                      <div className="text-end">
                        <div className="flex items-center justify-end gap-2">
                          <h3 className="text-base font-bold">{widget.title}</h3>
                          <BarChart3 className="h-4 w-4 text-primary" />
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{widget.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex h-52 items-end justify-around gap-6 rounded-xl border border-border/50 bg-background/40 px-8 pt-8 pb-4">
                      {widget.items.map((bar, idx) => {
                        const heightPct = Math.max(18, Math.round((bar.value / maxBar) * 100))
                        const isHov = activeHoverIdx === idx
                        return (
                          <div
                            key={idx}
                            title={`${bar.label}: ${bar.value.toLocaleString('en-US')}`}
                            onMouseEnter={() =>
                              setHoveredWidgetPoint({ widgetId: widget.id, index: idx })
                            }
                            onMouseLeave={() => setHoveredWidgetPoint(null)}
                            className="flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-2"
                          >
                            <span
                              dir="ltr"
                              className={`rounded-md px-2 py-0.5 text-xs font-bold transition-all ${
                                isHov
                                  ? 'bg-primary text-primary-foreground shadow'
                                  : 'text-foreground'
                              }`}
                            >
                              {isHov
                                ? bar.value.toLocaleString('en-US')
                                : formatCompactNumber(bar.value)}
                            </span>
                            <div className="flex w-full max-w-[64px] flex-1 items-end">
                              <div
                                className={`w-full rounded-t-xl transition-all duration-300 ${
                                  idx === 0
                                    ? 'bg-gradient-to-t from-primary/60 to-primary'
                                    : 'bg-gradient-to-t from-cyan-500/60 to-cyan-400'
                                } ${isHov ? 'brightness-125' : ''}`}
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span className="max-w-[140px] truncate text-center text-xs font-medium text-muted-foreground">
                              {bar.label}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              }

              if (widget.chartType === 'metric_distribution') {
                return (
                  <div
                    key={widget.id}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-6 lg:col-span-6"
                  >
                    <div className="mb-4 flex items-start justify-between">
                      <Activity className="h-5 w-5 text-cyan-400" />
                      <div className="text-end">
                        <h3 className="text-base font-bold">{widget.title}</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">{widget.subtitle}</p>
                      </div>
                    </div>

                    <div className="space-y-4 rounded-xl border border-border/50 bg-background/40 p-4">
                      {widget.metrics.map((m, i) => (
                        <div key={i} title={m.value.toLocaleString('en-US')}>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span
                              dir="ltr"
                              className={`font-bold ${
                                m.isNegative ? 'text-red-400' : 'text-primary'
                              }`}
                            >
                              {formatCompactNumber(m.value)}
                            </span>
                            <span className="font-medium text-muted-foreground">{m.label}</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                m.isNegative
                                  ? 'bg-gradient-to-r from-red-500/70 to-red-400'
                                  : 'bg-gradient-to-r from-primary to-cyan-400'
                              }`}
                              style={{ width: `${m.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              }

              return null
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card/40 p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <BarChart3 className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold">{L.emptyTitle}</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
              {canAnalyzeAndUpload ? L.emptyDescUpload : L.emptyDescViewer}
            </p>
            {canAnalyzeAndUpload && (
              <Link
                href={`/upload?projectId=${projectId}`}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground shadow hover:bg-primary/90"
              >
                {L.uploadNowBtn}
              </Link>
            )}
          </div>
        )}
      </div>
    </DashboardShell>
  )
}