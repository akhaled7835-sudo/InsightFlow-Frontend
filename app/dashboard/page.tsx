'use client'

import { useEffect, useState, useMemo } from 'react'
import { extractArabicTokens, formatLocalizedInsights } from '@/lib/insightTranslator'
import { decryptClientPayload } from '@/lib/crypto'
import type { BilingualAnalysisResult } from '@/lib/smartDataAnalyzer'
import Link from 'next/link'
import { DashboardShell } from '@/components/dashboard/dashboard-shell'
import { apiRequest, getSession } from '@/lib/api'
import { useWorkspaceRole } from '@/lib/useWorkspaceRole'
import { useTranslation } from '@/lib/i18n'
import {
  FolderKanban,
  FileSpreadsheet,
  Users,
  Sparkles,
  Upload,
  BarChart3,
  ArrowUpRight,
  Building2,
  Shield,
  Clock,
  Database,
  Layers,
  UserPlus,
  Activity,
} from 'lucide-react'

type WorkspaceProject = {
  id: string
  name: string
  description?: string
  createdAt?: string
}

type WorkspaceDataset = {
  projectId: string
  projectName: string
  datasetId: string
  fileName: string
  rowCount: number
  columnCount: number
  uploadedAt: string
  insights: Array<{ title: string; description: string }>
  analysisBilingual?: BilingualAnalysisResult
}

type WorkspaceMemberItem = {
  id: string
  name: string
  email: string
  role: string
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

function translateEnglishSingle(title: string, description: string, targetLang: string) {
  const rules = INSTANT_LANG_DICT[targetLang]
  if (!rules) return { title, description }
  let t = title
  let d = description
  for (const [pattern, replacement] of rules) {
    t = t.replace(pattern, replacement)
    d = d.replace(pattern, replacement)
  }
  return { title: t, description: d }
}

export default function DashboardPage() {
  const {
    activeWorkspaceId,
    activeWorkspace,
    role,
    canAnalyzeAndUpload,
    canManageTeam,
    loading: roleLoading,
  } = useWorkspaceRole()
  const { t, lang } = useTranslation()

  const roleLabels: Record<string, string> = {
    Owner: t.roleOwner,
    Admin: t.roleAdmin,
    Analyst: t.roleAnalyst,
    Viewer: t.roleViewer,
  }

  const [projects, setProjects] = useState<WorkspaceProject[]>([])
  const [datasets, setDatasets] = useState<WorkspaceDataset[]>([])
  const [members, setMembers] = useState<WorkspaceMemberItem[]>([])
  const [loading, setLoading] = useState(true)

  const session = getSession()
  const displayName = session?.fullName || (session as any)?.name || 'User'

  useEffect(() => {
    if (roleLoading) return

    let resolvedWsId = ''

    function syncMembersFromLocal(wsId: string, apiMembers?: WorkspaceMemberItem[]) {
      const removedKey = `insightflow_removed_members_${wsId}`
      const removedEmails = new Set<string>(
        JSON.parse(localStorage.getItem(removedKey) || '[]').map((e: string) => e.toLowerCase())
      )
      const savedTeam: WorkspaceMemberItem[] = JSON.parse(
        localStorage.getItem(`insightflow_team_${wsId}`) || '[]'
      )

      const baseList =
        apiMembers && apiMembers.length > 0
          ? apiMembers
          : Array.isArray(savedTeam)
            ? savedTeam
            : []

      const filtered = baseList.filter(
        (m) => !removedEmails.has((m.email || '').toLowerCase())
      )

      setMembers(filtered)
    }

    async function loadWorkspaceOverview() {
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

        if (!targetWsId) {
          setProjects([])
          setDatasets([])
          setMembers([])
          return
        }

        resolvedWsId = targetWsId

        const rawProjects = await apiRequest<any[]>(
          `/api/workspaces/${targetWsId}/projects`
        ).catch(() => [])

        const mappedProjects: WorkspaceProject[] = Array.isArray(rawProjects)
          ? rawProjects
              .map((p: any) => {
                const pid = p.id || p.projectId
                if (!pid) return null
                const resolvedName =
                  p.name || p.title || p.projectName || p.Name || p.Title || 'Untitled Project'
                return {
                  id: pid,
                  name: resolvedName,
                  description: p.description || p.Description,
                  createdAt: p.createdAt || p.CreatedAt,
                }
              })
              .filter(Boolean) as WorkspaceProject[]
          : []

        setProjects(mappedProjects)

        const rawMembers = await apiRequest<any[]>(
          `/api/workspaces/${targetWsId}/members`
        ).catch(() => [])
        const mappedMembers: WorkspaceMemberItem[] = Array.isArray(rawMembers)
          ? rawMembers.map((m: any) => ({
              id: m.userId || m.id || m.email,
              name: m.fullName || m.userName || m.email?.split('@')[0] || 'Member',
              email: m.email || '',
              role: m.role || 'Viewer',
            }))
          : []
        syncMembersFromLocal(targetWsId, mappedMembers)

        const collectedDatasets: WorkspaceDataset[] = []
        for (const proj of mappedProjects) {
          const storageKey = `insightflow_project_files_${proj.id}`
          const cached = JSON.parse(localStorage.getItem(storageKey) || '[]')
          const remoteFiles = await apiRequest<any[]>(`/api/projects/${proj.id}/files`).catch(
            () => []
          )

          const cachedMap = new Map<string, any>(
            Array.isArray(cached)
              ? cached.flatMap((c: any) => [
                  [c.id, c],
                  [c.fileId, c],
                  [c.name, c],
                ])
              : []
          )

          const filesSource =
            Array.isArray(remoteFiles) && remoteFiles.length > 0 ? remoteFiles : cached

          if (Array.isArray(filesSource)) {
            for (const ds of filesSource) {
              const dsId = ds.datasetId || ds.id
              const fname = ds.fileName || ds.originalFileName || ds.name || 'Dataset'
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

              const insArr =
                Array.isArray(localMatch?.insights) && localMatch.insights.length > 0
                  ? localMatch.insights
                  : Array.isArray(ds.insights)
                    ? ds.insights
                    : []

              let rows = ds.rowCount ?? localMatch?.rowCount ?? 0
              if (rows === 0 && Array.isArray(insArr)) {
                for (const ins of insArr) {
                  const m = ins.description?.match(/\((\d+)\s*(?:صف|rows|Zeilen)\)/)
                  if (m?.[1]) {
                    rows = Number(m[1])
                    break
                  }
                }
              }

              collectedDatasets.push({
                projectId: proj.id,
                projectName: proj.name,
                datasetId: dsId,
                fileName: fname,
                rowCount: rows,
                columnCount: ds.columnCount ?? localMatch?.columnCount ?? 0,
                uploadedAt:
                  ds.uploadedAt ||
                  ds.createdAt ||
                  localMatch?.uploadedAt ||
                  new Date().toISOString(),
                insights: insArr,
                analysisBilingual: bilingualData,
              })
            }
          }
        }

        collectedDatasets.sort(
          (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        )
        setDatasets(collectedDatasets)
      } catch (error) {
        console.error('Failed to load workspace overview:', error)
      } finally {
        setLoading(false)
      }
    }

    loadWorkspaceOverview()

    const handleTeamUpdate = () => {
      if (resolvedWsId) {
        syncMembersFromLocal(resolvedWsId)
      }
    }
    window.addEventListener('insightflow_team_updated', handleTeamUpdate)
    return () => window.removeEventListener('insightflow_team_updated', handleTeamUpdate)
  }, [activeWorkspaceId, roleLoading])

  const totalRecords = useMemo(
    () => datasets.reduce((acc, d) => acc + d.rowCount, 0),
    [datasets]
  )

  const [tokenDict, setTokenDict] = useState<Record<string, string>>({})
  const latestInsights = useMemo(() => {
    const all: Array<{
      title: string
      description: string
      fileName: string
      projectId: string
      hasBilingual: boolean
    }> = []

    datasets.forEach((ds) => {
      let chosenList = ds.insights
      let hasBilingual = false

      if (ds.analysisBilingual) {
        hasBilingual = true
        if (lang === 'ar' && ds.analysisBilingual.ar?.insights?.length) {
          chosenList = ds.analysisBilingual.ar.insights
        } else if (ds.analysisBilingual.en?.insights?.length) {
          chosenList = ds.analysisBilingual.en.insights
        }
      }

      chosenList.forEach((ins) => {
        if (
          !ins.title?.includes('اكتمال البيانات') &&
          !/Data Completeness|Datenvollständigkeit|Production Log Completeness|اكتمال سجلات/i.test(
            ins.title || ''
          )
        ) {
          all.push({
            title: ins.title,
            description: ins.description,
            fileName: ds.fileName,
            projectId: ds.projectId,
            hasBilingual,
          })
        }
      })
    })
    return all.slice(0, 4)
  }, [datasets, lang])

  useEffect(() => {
    const legacyItems = latestInsights.filter((i) => !i.hasBilingual)
    if (lang === 'ar' || legacyItems.length === 0) {
      setTokenDict({})
      return
    }
    const tokens = extractArabicTokens(legacyItems)
    if (tokens.length === 0) return

    const cacheKey = `insightflow_all_tokens_${lang}`
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null')
      if (cached && typeof cached === 'object') {
        setTokenDict(cached)
        return
      }
    } catch {
      // ignore
    }

    fetch('/api/copilot/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Translate each short Arabic word/phrase in this array into language "${lang}". Return ONLY a valid JSON object {"original": "translation"}:\n${JSON.stringify(tokens)}`,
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
            setTokenDict(parsed)
            localStorage.setItem(cacheKey, JSON.stringify(parsed))
          }
        }
      })
      .catch(() => null)
  }, [latestInsights, lang])

  const localizedLatestInsights = useMemo(() => {
    return latestInsights.map((item) => {
      if (item.hasBilingual) {
        if (lang === 'ar' || lang === 'en') {
          return item
        }
        const instant = translateEnglishSingle(item.title, item.description, lang)
        return {
          ...item,
          title: instant.title,
          description: instant.description,
        }
      }

      const translated = formatLocalizedInsights([item], lang, tokenDict)[0]
      const baseTitle = translated?.title ?? item.title
      const baseDesc = translated?.description ?? item.description
      if (lang !== 'ar' && lang !== 'en') {
        const instant = translateEnglishSingle(baseTitle, baseDesc, lang)
        return { ...item, title: instant.title, description: instant.description }
      }
      return { ...item, title: baseTitle, description: baseDesc }
    })
  }, [latestInsights, lang, tokenDict])

  return (
    <DashboardShell activeItem="overview">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        {/* Welcome & Active Department Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-gradient-to-l from-primary/10 via-card/70 to-card/40 p-6">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                <Building2 className="h-3.5 w-3.5" />
                {activeWorkspace?.name || t.proWorkspace}
              </span>
              {role && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  <Shield className="h-3 w-3 text-primary" />
                  {t.yourRole}: {roleLabels[role] || role}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              {t.welcomeUserPrefix} {displayName}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {t.dashOverviewDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canAnalyzeAndUpload && (
              <Link
                href="/upload"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow hover:bg-primary/90"
              >
                <Upload className="h-4 w-4" />
                {t.uploadDataFile}
              </Link>
            )}
            <Link
              href="/analytics"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs font-semibold hover:bg-secondary/80"
            >
              <BarChart3 className="h-4 w-4 text-primary" />
              {t.analyticsCenter}
            </Link>
          </div>
        </div>

        {/* Workspace KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card/50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t.deptProjects}</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <FolderKanban className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold">{loading ? '...' : projects.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.isolatedInDept}</p>
          </div>

          <div className="rounded-2xl border border-border bg-card/50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t.dataSources}</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                <FileSpreadsheet className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold">{loading ? '...' : datasets.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.excelCsvUploaded}</p>
          </div>

          <div className="rounded-2xl border border-border bg-card/50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t.analyzedRecords}</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold">
              {loading ? '...' : totalRecords.toLocaleString(lang)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t.totalProcessedRows}</p>
          </div>

          <div className="rounded-2xl border border-border bg-card/50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t.teamMembersCard}</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold">{loading ? '...' : members.length || 1}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.customDeptPermissions}</p>
          </div>
        </div>

        {/* Recent Projects & Team Members */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-border bg-card/50 p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-primary" />
                <h2 className="text-base font-bold">{t.recentDeptProjects}</h2>
              </div>
              <Link
                href="/projects"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                {t.viewAll}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {loading ? (
              <p className="py-8 text-center text-xs text-muted-foreground animate-pulse">
                {t.loadingDeptProjects}
              </p>
            ) : projects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background/40 p-8 text-center">
                <p className="text-sm font-medium">{t.noProjectsInDept}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {canAnalyzeAndUpload ? t.startCreateProjectDesc : t.noProjectsViewerDesc}
                </p>
                {canAnalyzeAndUpload && (
                  <Link
                    href="/upload"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t.createProjectUploadBtn}
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {projects.slice(0, 4).map((proj) => (
                  <div
                    key={proj.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/40 p-3.5 transition-colors hover:border-primary/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{proj.name}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {proj.createdAt
                          ? new Date(proj.createdAt).toLocaleDateString(lang)
                          : t.activeNow}
                      </p>
                    </div>
                    <Link
                      href={`/projects/${proj.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/25"
                    >
                      {t.openDashboard}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-border bg-card/50 p-6 lg:col-span-5">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  <h2 className="text-base font-bold">{t.deptTeamTitle}</h2>
                </div>
                <Link
                  href="/team"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  {t.manageTeamBtn}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="space-y-2.5">
                {members.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-foreground">{m.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{m.email}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                      {roleLabels[m.role] || m.role}
                    </span>
                  </div>
                ))}
                {!loading && members.length === 0 && (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    {t.activeMemberOnly}
                  </p>
                )}
              </div>
            </div>

            {canManageTeam && (
              <Link
                href="/team"
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 py-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
              >
                <UserPlus className="h-4 w-4" />
                {t.inviteMembersBtn}
              </Link>
            )}
          </div>
        </div>

        {/* Latest AI Insights across the Workspace */}
        <div className="rounded-2xl border border-border bg-card/50 p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-bold">{t.latestDeptAiInsights}</h2>
            </div>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              {t.advancedAnalyticsBtn}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {localizedLatestInsights.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {localizedLatestInsights.map((item, idx) => (
                <Link
                  key={idx}
                  href={`/projects/${item.projectId}`}
                  className="rounded-xl border border-border/70 bg-background/40 p-4 transition-all hover:border-primary/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{item.title}</span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                      {item.fileName}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 p-4 text-xs text-muted-foreground">
              <Activity className="h-4 w-4 shrink-0 text-primary" />
              <span>{t.emptyInsightsBanner}</span>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  )
}