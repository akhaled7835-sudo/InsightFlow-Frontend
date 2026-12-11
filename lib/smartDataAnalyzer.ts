import * as XLSX from 'xlsx'

export type SmartKpi = {
  title: string
  value: string
  change: string
  isNegative: boolean
  sparkline: string
  icon: 'target' | 'trend' | 'award' | 'layers'
}

export type SmartChartWidget =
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

export type LocalAnalysisResult = {
  rowCount: number
  columnCount: number
  columnNames: string[]
  sampleRows: Array<Record<string, any>>
  kpis: SmartKpi[]
  widgets: SmartChartWidget[]
  insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }>
}

function findColumn(cols: string[], patterns: RegExp[]): string | undefined {
  for (const pat of patterns) {
    const found = cols.find((c) => pat.test(c.trim()))
    if (found) return found
  }
  return undefined
}

function toNum(val: any): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (typeof val === 'string') {
    const cleaned = val.replace(/[,$\s%]/g, '')
    const parsed = parseFloat(cleaned)
    return isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function isNumericValue(val: any): boolean {
  if (val === null || val === undefined || String(val).trim() === '') return false
  if (typeof val === 'number') return !isNaN(val)
  const cleaned = String(val).replace(/[,$\s%]/g, '')
  return cleaned !== '' && !isNaN(Number(cleaned))
}

function isIdentifierColumn(colName: string): boolean {
  return /^(id|serial|seq|no|number|code|phone|mobile|tel|ssn|national_id|emp_id|employee_id|staff_id|projectid|project_id)$|_id$|_code$|_no$|مسلسل|المسلسل|تسلسل|التسلسل|هاتف|الهاتف|موبايل|الموبايل|تليفون|الرقم\s*الوظيفي|رقم\s*وظيفي|رقم\s*الموظف|كود|الكود|الرقم\s*القومي|رقم\s*قومي|بطاقة/i.test(
    colName.trim()
  )
}

function fmtNum(n: number, decimals = 0): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function sanitizeInsights(
  list: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }>
) {
  return list.map((item) => ({
    ...item,
    title: item.title.replace(/%(\d+(?:\.\d+)?)%/g, '$1%').replace(/%{2,}/g, '%'),
    description: item.description.replace(/%(\d+(?:\.\d+)?)%/g, '$1%').replace(/%{2,}/g, '%'),
  }))
}

export async function analyzeSpreadsheetClientSide(
  file: File,
  lang: string = 'ar'
): Promise<LocalAnalysisResult> {
  const isAr = lang === 'ar'
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    return { rowCount: 0, columnCount: 0, columnNames: [], sampleRows: [], kpis: [], widgets: [], insights: [] }
  }
  const sheet = workbook.Sheets[firstSheetName]
  if (!sheet) {
    return { rowCount: 0, columnCount: 0, columnNames: [], sampleRows: [], kpis: [], widgets: [], insights: [] }
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: null })
  const rowCount = rows.length
  const columnNames = rows[0] ? Object.keys(rows[0]) : []
  const columnCount = columnNames.length
  const sampleRows = rows.slice(0, 50)

  if (rowCount === 0) {
    return { rowCount: 0, columnCount: 0, columnNames: [], sampleRows: [], kpis: [], widgets: [], insights: [] }
  }

  let missingValuesCount = 0
  for (const r of rows) {
    for (const col of columnNames) {
      if (r[col] === null || r[col] === undefined || String(r[col]).trim() === '') {
        missingValuesCount++
      }
    }
  }

  // =========================================================================
  // 1. وضع تحليل محفظة مشاريع المقاولات والإنشاءات (Construction Portfolio)
  // =========================================================================
  const budgetCol = findColumn(columnNames, [/^budget$|planned_cost|plannedcost|ميزانية|الميزانية|التكلفة_المخططة/i])
  const actualCostCol = findColumn(columnNames, [/^actualcost$|actual_cost|التكلفة_الفعلية|تكلفة_فعلية/i])
  const plannedDurCol = findColumn(columnNames, [/plannedduration|planned_duration|المدة_المخططة/i])
  const actualDurCol = findColumn(columnNames, [/actualduration|actual_duration|المدة_الفعلية/i])
  const delayFlagCol = findColumn(columnNames, [/^delay$|is_delayed|تأخير|متأخر/i])
  const overrunFlagCol = findColumn(columnNames, [/^costoverrun$|cost_overrun|تجاوز_الميزانية/i])
  const contractorCol = findColumn(columnNames, [/contractor|subcontractor|مقاول|المقاول/i])
  const projTypeCol = findColumn(columnNames, [/projecttype|project_type|نوع_المشروع/i])
  const regionCol = findColumn(columnNames, [/region|city|location|منطقة|المنطقة|مدينة/i])
  const permitsCol = findColumn(columnNames, [/permitsdelay|permits_delay|تأخر_التراخيص/i])
  const safetyCol = findColumn(columnNames, [/safetyincidents|safety_incidents|حوادث_السلامة/i])

  if (budgetCol && actualCostCol) {
    let totalBudget = 0
    let totalActualCost = 0
    let overrunProjectsCount = 0
    let delayedProjectsCount = 0
    let totalDelayDays = 0
    let totalPermitsDelay = 0
    let totalSafetyIncidents = 0

    const byType = new Map<string, { count: number; budget: number; actual: number; overrunPctSum: number }>()
    const byContractor = new Map<string, { count: number; budget: number; actual: number; delayed: number }>()
    const byRegion = new Map<string, { count: number; budget: number; actual: number }>()

    for (const r of rows) {
      const b = toNum(r[budgetCol])
      const ac = toNum(r[actualCostCol])
      totalBudget += b
      totalActualCost += ac

      const isOverrun = overrunFlagCol ? toNum(r[overrunFlagCol]) === 1 : ac > b
      if (isOverrun) overrunProjectsCount++

      const pDur = plannedDurCol ? toNum(r[plannedDurCol]) : 0
      const aDur = actualDurCol ? toNum(r[actualDurCol]) : 0
      const isDelayed = delayFlagCol ? toNum(r[delayFlagCol]) === 1 : aDur > pDur
      if (isDelayed) delayedProjectsCount++
      if (aDur > pDur) totalDelayDays += aDur - pDur

      if (permitsCol) totalPermitsDelay += toNum(r[permitsCol])
      if (safetyCol) totalSafetyIncidents += toNum(r[safetyCol])

      if (projTypeCol && r[projTypeCol]) {
        const key = String(r[projTypeCol]).trim()
        const curr = byType.get(key) || { count: 0, budget: 0, actual: 0, overrunPctSum: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        curr.overrunPctSum += b > 0 ? ((ac - b) / b) * 100 : 0
        byType.set(key, curr)
      }

      if (contractorCol && r[contractorCol]) {
        const key = String(r[contractorCol]).trim()
        const curr = byContractor.get(key) || { count: 0, budget: 0, actual: 0, delayed: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        if (isDelayed) curr.delayed++
        byContractor.set(key, curr)
      }

      if (regionCol && r[regionCol]) {
        const key = String(r[regionCol]).trim()
        const curr = byRegion.get(key) || { count: 0, budget: 0, actual: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        byRegion.set(key, curr)
      }
    }

    const totalVariance = totalActualCost - totalBudget
    const variancePct = totalBudget > 0 ? ((totalVariance / totalBudget) * 100).toFixed(1) : '0.0'
    const delayRatePct = ((delayedProjectsCount / rowCount) * 100).toFixed(1)
    const overrunRatePct = ((overrunProjectsCount / rowCount) * 100).toFixed(1)

    const kpis: SmartKpi[] = [
      {
        title: isAr ? 'إجمالي الميزانيات المعتمدة' : 'Total Approved Budget',
        value: fmtNum(totalBudget, 0),
        change: `${fmtNum(rowCount)} ${isAr ? 'مشروع هندسي' : 'projects'}`,
        isNegative: false,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'layers',
      },
      {
        title: isAr ? 'إجمالي التكلفة الفعلية' : 'Total Actual Cost',
        value: fmtNum(totalActualCost, 0),
        change: `${Number(variancePct) >= 0 ? '+' : ''}${variancePct}% ${isAr ? 'انحراف' : 'variance'}`,
        isNegative: totalVariance > 0,
        sparkline: 'M2 24 L22 18 L44 12 L62 10 L78 4',
        icon: 'trend',
      },
      {
        title: isAr ? 'صافي تجاوز الميزانيات' : 'Total Cost Overrun',
        value: `${totalVariance > 0 ? '+' : ''}${fmtNum(totalVariance, 0)}`,
        change: `${overrunProjectsCount} ${isAr ? 'مشروع متجاوز' : 'over-budget'} (${overrunRatePct}%)`,
        isNegative: totalVariance > 0,
        sparkline: 'M2 8 L20 14 L40 18 L60 22 L78 27',
        icon: 'target',
      },
      {
        title: isAr ? 'نسبة المشاريع المتأخرة' : 'Schedule Delay Rate',
        value: `${delayRatePct}%`,
        change: `${delayedProjectsCount} ${isAr ? 'مشروع متأخر زمنياً' : 'delayed projects'}`,
        isNegative: Number(delayRatePct) > 40,
        sparkline: 'M2 20 L25 18 L45 12 L65 8 L78 4',
        icon: 'award',
      },
    ]

    const widgets: SmartChartWidget[] = []
    const insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = []

    const completenessPct = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
    insights.push({
      title: isAr ? `اكتمال بيانات محفظة المشاريع بنسبة ${completenessPct}%` : `Portfolio Data Completeness: ${completenessPct}%`,
      description: isAr
        ? `تم تحليل (${fmtNum(rowCount)}) مشروع إنشائي عبر (${columnCount}) مؤشر هندسي ومالي وزمني لتمكين الإدارة العليا من متابعة الأداء الكلي.`
        : `Analyzed (${fmtNum(rowCount)}) construction projects across (${columnCount}) financial and schedule KPIs.`,
      severity: 'positive',
    })

    if (totalVariance > 0) {
      insights.push({
        title: isAr
          ? `تنبيه مالي: تجاوز الميزانية في ${overrunRatePct}% من المشاريع`
          : `Budget Risk: ${overrunRatePct}% of Projects Over Budget`,
        description: isAr
          ? `بلغت التكلفة الفعلية للمحفظة ${fmtNum(totalActualCost, 0)} مقابل ميزانية مخططة ${fmtNum(totalBudget, 0)}، بفارق تجاوز قدره ${fmtNum(totalVariance, 0)} (+${variancePct}%). التوصية: تفعيل ضوابط أوامر التغيير (Client Changes) ومراجعة عقود توريد المواد ذات التضخم المرتفع.`
          : `Actual portfolio cost reached ${fmtNum(totalActualCost, 0)} vs ${fmtNum(totalBudget, 0)} budget (+${variancePct}% overrun). Recommendation: Enforce strict change-order governance and lock supplier material rates.`,
        severity: 'danger',
      })
    }

    if (delayedProjectsCount > 0) {
      const avgDelay = Math.round(totalDelayDays / Math.max(delayedProjectsCount, 1))
      const avgPermits = Math.round(totalPermitsDelay / rowCount)
      insights.push({
        title: isAr
          ? `مخاطر الجدول الزمني: تأخر ${delayRatePct}% من المشاريع بمتوسط ${avgDelay} يوم`
          : `Schedule Risk: ${delayRatePct}% Projects Delayed (Avg ${avgDelay} Days)`,
        description: isAr
          ? `تأخر تنفيذ ${fmtNum(delayedProjectsCount)} مشروع عن المدة المخططة، مع متوسط تأخير في استخراج التراخيص يبلغ ${avgPermits} يوماً وإجمالي ${fmtNum(totalSafetyIncidents)} حادث سلامة مسجل. التوصية: البدء المبكر في إجراءات التراخيص وتكثيف رقابة السلامة المهنية في المواقع المعقدة.`
          : `${fmtNum(delayedProjectsCount)} projects missed planned schedules (avg ${avgDelay} days delay, avg ${avgPermits} days permit delay, ${fmtNum(totalSafetyIncidents)} safety incidents). Recommendation: Fast-track permitting and tighten site safety audits.`,
        severity: 'danger',
      })
    }

    if (byType.size > 0) {
      const sortedTypes = Array.from(byType.entries()).sort((a, b) => b[1].actual - a[1].actual)
      const topType = sortedTypes[0]!
      const lowType = sortedTypes[sortedTypes.length - 1]!
      const topTypeShare = Math.round((topType[1].count / rowCount) * 100)

      widgets.push({
        id: 'const-type-trend',
        chartType: 'trend_line',
        title: isAr ? 'التكلفة الفعلية مقابل الميزانية حسب نوع المشروع' : 'Actual Cost vs Planned Budget by Project Type',
        subtitle: isAr ? 'مقارنة الإنفاق الفعلي (الخط الأزرق) بالميزانية المعتمدة (الخط المتقطع)' : 'Actual expenditure vs approved budget per sector',
        points: sortedTypes.map(([label, st]) => ({
          label,
          actual: Math.round(st.actual),
          benchmark: Math.round(st.budget),
        })),
        changePct: `+${variancePct}%`,
        isNegative: totalVariance > 0,
      })

      widgets.push({
        id: 'const-type-donut',
        chartType: 'donut_share',
        title: isAr ? 'توزيع محفظة المشاريع حسب النوع' : 'Portfolio Share by Project Type',
        subtitle: isAr
          ? `تمثل مشاريع (${topType[0]}) نسبة ${topTypeShare}% (${topType[1].count} مشروع)`
          : `(${topType[0]}) represents ${topTypeShare}% (${topType[1].count} projects)`,
        primaryLabel: topType[0],
        primaryCount: topType[1].count,
        secondaryCount: rowCount - topType[1].count,
        percentage: topTypeShare,
      })

      if (sortedTypes.length >= 2) {
        const diffPct = lowType[1].actual > 0 ? Math.round(((topType[1].actual - lowType[1].actual) / lowType[1].actual) * 100) : 100
        widgets.push({
          id: 'const-type-comp',
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة حجم الإنفاق: ${topType[0]} مقابل ${lowType[0]}`
            : `Expenditure Gap: ${topType[0]} vs ${lowType[0]}`,
          subtitle: isAr ? 'مقارنة إجمالي التكلفة الفعلية بين أعلى وأقل قطاع إنشائي' : 'Actual cost comparison between highest and lowest sectors',
          items: [
            { label: topType[0], value: Math.round(topType[1].actual) },
            { label: lowType[0], value: Math.round(lowType[1].actual) },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })
      }
    }

    if (byContractor.size > 0) {
      const sortedContractors = Array.from(byContractor.entries()).sort((a, b) => b[1].actual - a[1].actual)
      const topC = sortedContractors[0]!
      const lowC = sortedContractors[sortedContractors.length - 1]!
      const topCShare = Math.round((topC[1].count / rowCount) * 100)

      widgets.push({
        id: 'const-contractor-donut',
        chartType: 'donut_share',
        title: isAr ? 'توزيع المشاريع على المقاولين' : 'Project Allocation by Contractor',
        subtitle: isAr
          ? `ينفذ المقاول (${topC[0]}) نسبة ${topCShare}% (${topC[1].count} مشروع) من المحفظة`
          : `(${topC[0]}) executes ${topCShare}% (${topC[1].count} projects)`,
        primaryLabel: topC[0],
        primaryCount: topC[1].count,
        secondaryCount: rowCount - topC[1].count,
        percentage: topCShare,
      })

      if (sortedContractors.length >= 2) {
        const diffPct = lowC[1].actual > 0 ? Math.round(((topC[1].actual - lowC[1].actual) / lowC[1].actual) * 100) : 100
        widgets.push({
          id: 'const-contractor-comp',
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة حجم عقود المقاولين: ${topC[0]} مقابل ${lowC[0]}`
            : `Contractor Volume: ${topC[0]} vs ${lowC[0]}`,
          subtitle: isAr ? 'مقارنة إجمالي التكلفة الفعلية للمشاريع المنفذة لكل مقاول' : 'Total actual project value per contractor',
          items: [
            { label: topC[0], value: Math.round(topC[1].actual) },
            { label: lowC[0], value: Math.round(lowC[1].actual) },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })

        const worstOverrunC = [...sortedContractors].sort(
          (a, b) => (b[1].actual - b[1].budget) / Math.max(b[1].budget, 1) - (a[1].actual - a[1].budget) / Math.max(a[1].budget, 1)
        )[0]!
        const worstPct = (((worstOverrunC[1].actual - worstOverrunC[1].budget) / Math.max(worstOverrunC[1].budget, 1)) * 100).toFixed(1)

        insights.push({
          title: isAr
            ? `تقييم أداء المقاولين: (${worstOverrunC[0]}) الأعلى انحرافاً في التكلفة (+${worstPct}%)`
            : `Contractor Audit: (${worstOverrunC[0]}) Highest Cost Variance (+${worstPct}%)`,
          description: isAr
            ? `سجل المقاول '${worstOverrunC[0]}' أعلى نسبة تجاوز عن الميزانية بواقع +${worstPct}% عبر ${worstOverrunC[1].count} مشروع (منها ${worstOverrunC[1].delayed} مشروع متأخر)، بينما يتصدر '${topC[0]}' حجم الأعمال المنفذة بإجمالي ${fmtNum(topC[1].actual, 0)}. التوصية: ربط صرف المستخلصات للمقاول '${worstOverrunC[0]}' بتحقيق مستهدفات الجدول الزمني والتكلفة.`
            : `'${worstOverrunC[0]}' recorded a +${worstPct}% cost overrun across ${worstOverrunC[1].count} projects (${worstOverrunC[1].delayed} delayed). Recommendation: Tie milestone payments to schedule and budget compliance.`,
          severity: 'warning',
        })
      }
    }

    widgets.push({
      id: 'const-financial-summary',
      chartType: 'metric_distribution',
      title: isAr ? 'الملخص المالي لمحفظة المشاريع' : 'Executive Portfolio Financial Summary',
      subtitle: isAr ? 'مقارنة الميزانية المخططة والتكلفة الفعلية وقيمة التجاوز المالي' : 'Comparison of approved budget, actual cost, and net overrun',
      metrics: [
        { label: isAr ? 'إجمالي الميزانية المعتمدة' : 'Approved Budget', value: Math.round(totalBudget), pct: Math.min(100, Math.round((totalBudget / Math.max(totalActualCost, 1)) * 100)), isNegative: false },
        { label: isAr ? 'إجمالي التكلفة الفعلية' : 'Total Actual Cost', value: Math.round(totalActualCost), pct: 100, isNegative: false },
        { label: isAr ? 'صافي تجاوز التكاليف' : 'Net Cost Overrun', value: Math.round(Math.abs(totalVariance)), pct: Math.min(100, Math.max(12, Math.round((Math.abs(totalVariance) / Math.max(totalActualCost, 1)) * 100))), isNegative: totalVariance > 0 },
      ],
    })

    if (byRegion.size > 0) {
      const sortedReg = Array.from(byRegion.entries()).sort((a, b) => b[1].actual - a[1].actual)
      const topReg = sortedReg[0]!
      const lowReg = sortedReg[sortedReg.length - 1]!
      insights.push({
        title: isAr
          ? `التوزيع الجغرافي: (${topReg[0]}) تستحوذ على أعلى إنفاق إنشائي`
          : `Regional Footprint: (${topReg[0]}) Leads Construction Spend`,
        description: isAr
          ? `تتركز أعلى تكلفة تنفيذ في منطقة '${topReg[0]}' بإجمالي ${fmtNum(topReg[1].actual, 0)} عبر ${topReg[1].count} مشروع، مقارنة بـ ${fmtNum(lowReg[1].actual, 0)} في منطقة '${lowReg[0]}'. التوصية: تعزيز الرقابة الميدانية وسلاسل الإمداد في '${topReg[0]}'.`
          : `'${topReg[0]}' accounts for ${fmtNum(topReg[1].actual, 0)} across ${topReg[1].count} projects vs ${fmtNum(lowReg[1].actual, 0)} in '${lowReg[0]}'. Recommendation: Strengthen regional supply-chain oversight in '${topReg[0]}'.`,
        severity: 'positive',
      })
    }

   // قراءة تنفيذية منظمة: كل مؤشر في بطاقة مستقلة واضحة في بداية التقرير
    const topTypeEntry = Array.from(byType.entries()).sort((a, b) => b[1].actual - a[1].actual)[0]
    const lowTypeEntry = Array.from(byType.entries()).sort((a, b) => a[1].actual - b[1].actual)[0]
    const topContEntry = Array.from(byContractor.entries()).sort((a, b) => b[1].actual - a[1].actual)[0]
    const lowContEntry = Array.from(byContractor.entries()).sort((a, b) => a[1].actual - b[1].actual)[0]

    const dashboardCards: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = [
      {
        title: isAr
          ? 'قراءة لوحة التحكم (1/4) — الموقف المالي العام للمحفظة'
          : 'Dashboard Readout (1/4) — Overall Financial Position',
        description: isAr
          ? `تبلغ الميزانية المعتمدة للمحفظة ${fmtNum(totalBudget, 0)} مقابل تكلفة فعلية ${fmtNum(totalActualCost, 0)}، بصافي تجاوز قدره ${fmtNum(totalVariance, 0)} (+${variancePct}%) عبر ${fmtNum(overrunProjectsCount)} مشروع (${overrunRatePct}%).`
          : `Total approved budget is ${fmtNum(totalBudget, 0)} vs ${fmtNum(totalActualCost, 0)} actual cost, resulting in a net overrun of ${fmtNum(totalVariance, 0)} (+${variancePct}%) across ${fmtNum(overrunProjectsCount)} projects (${overrunRatePct}%).`,
        severity: totalVariance > 0 ? 'danger' : 'positive',
      },
      {
        title: isAr
          ? 'قراءة لوحة التحكم (2/4) — الموقف الزمني والتنفيذي'
          : 'Dashboard Readout (2/4) — Schedule & Execution Status',
        description: isAr
          ? `يوجد ${fmtNum(delayedProjectsCount)} مشروع من أصل ${fmtNum(rowCount)} (${delayRatePct}%) متأخر عن الجدول الزمني المخطط للتسليم، بينما التزم ${fmtNum(rowCount - delayedProjectsCount)} مشروع بالجدول الزمني.`
          : `${fmtNum(delayedProjectsCount)} out of ${fmtNum(rowCount)} projects (${delayRatePct}%) are behind schedule, while ${fmtNum(rowCount - delayedProjectsCount)} projects remained on schedule.`,
        severity: Number(delayRatePct) > 40 ? 'warning' : 'positive',
      },
    ]

    if (topTypeEntry && lowTypeEntry) {
      dashboardCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (3/4) — توزيع الإنفاق حسب قطاعات المشاريع'
          : 'Dashboard Readout (3/4) — Expenditure by Project Sector',
        description: isAr
          ? `تتصدر مشاريع '${topTypeEntry[0]}' حجم الإنفاق الفعلي بقيمة ${fmtNum(topTypeEntry[1].actual, 0)} (${Math.round((topTypeEntry[1].count / rowCount) * 100)}% من المشاريع)، تليها باقي القطاعات وصولاً إلى '${lowTypeEntry[0]}' بقيمة ${fmtNum(lowTypeEntry[1].actual, 0)}.`
          : `'${topTypeEntry[0]}' leads actual expenditure at ${fmtNum(topTypeEntry[1].actual, 0)} (${Math.round((topTypeEntry[1].count / rowCount) * 100)}% of projects), down to '${lowTypeEntry[0]}' at ${fmtNum(lowTypeEntry[1].actual, 0)}.`,
        severity: 'positive',
      })
    }

    if (topContEntry && lowContEntry) {
      dashboardCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (4/4) — مقارنة حجم عقود المقاولين'
          : 'Dashboard Readout (4/4) — Contractor Volume Comparison',
        description: isAr
          ? `يستحوذ المقاول '${topContEntry[0]}' على أعلى حجم عقود منفذة بقيمة ${fmtNum(topContEntry[1].actual, 0)} (${topContEntry[1].count} مشروع)، مقابل ${fmtNum(lowContEntry[1].actual, 0)} للمقاول '${lowContEntry[0]}'.`
          : `'${topContEntry[0]}' holds the largest executed volume at ${fmtNum(topContEntry[1].actual, 0)} (${topContEntry[1].count} projects), compared to ${fmtNum(lowContEntry[1].actual, 0)} for '${lowContEntry[0]}'.`,
        severity: 'positive',
      })
    }

    insights.unshift(...dashboardCards)

    return {
      rowCount,
      columnCount,
      columnNames,
      sampleRows,
      kpis: kpis.slice(0, 4),
      widgets,
      insights: sanitizeInsights(insights),
    }
  }

  // =========================================================================
  // 2. وضع تحليل المبيعات والتجارة والتجزئة (Sales / Retail / FMCG)
  // =========================================================================
  const volCol = findColumn(columnNames, [/sales_volume|volume|qty|quantity|units|كمية|الكمية|مبيعات_الكمية/i])
  const priceCol = findColumn(columnNames, [/^price$|unit_price|selling_price|سعر|السعر/i])
  const salesCol = findColumn(columnNames, [/^sales$|revenue|total_sales|amount|إيراد|ايراد|مبيعات/i])
  const costCol = findColumn(columnNames, [/supplier_cost|unit_cost|cost|تكلفة|التكلفة/i])
  const profitCol = findColumn(columnNames, [/profit|net_profit|ربح|الربح/i])
  const stockCol = findColumn(columnNames, [/stock_level|stock|inventory|مخزون|المخزون|رصيد/i])
  const leadCol = findColumn(columnNames, [/lead_time|replenishment|توريد|مدة_التوريد/i])
  const catCol = findColumn(columnNames, [
    /product_category|category|product|item|job|role|title|department|فئة|الفئة|صنف|الصنف|منتج|وظيفة|الوظيفة|مسمى|قسم|القسم/i,
  ])
  const locCol = findColumn(columnNames, [
    /store_location|location|site|region|city|branch|governorate|area|موقع|الموقع|منطقة|المنطقة|فرع|الفرع|مدينة|المدينة|محافظة/i,
  ])

  let totalRevenue = 0
  let totalCost = 0
  let totalProfit = 0
  let totalVolume = 0
  let lossCount = 0
  let totalLossAmount = 0
  let stockoutRiskCount = 0
  let criticalStockoutCount = 0
  let leadTimeRiskCount = 0
  let overstockCount = 0

  const catStats = new Map<string, { count: number; volume: number; revenue: number; profit: number; priceSum: number; lossCount: number }>()
  const locStats = new Map<string, { count: number; volume: number; revenue: number; profit: number; priceSum: number; lossCount: number }>()

  for (const r of rows) {
    const vol = volCol ? toNum(r[volCol]) : 1
    const price = priceCol ? toNum(r[priceCol]) : 0
    const unitCost = costCol ? toNum(r[costCol]) : 0

    const rev = priceCol && volCol ? price * vol : salesCol ? toNum(r[salesCol]) : price * vol
    const cost = costCol ? (volCol ? unitCost * vol : unitCost) : 0
    const prof = profitCol ? toNum(r[profitCol]) : costCol ? rev - cost : 0

    totalVolume += volCol ? vol : 0
    totalRevenue += rev
    totalCost += cost
    totalProfit += prof

    if (priceCol && costCol && price < unitCost) {
      lossCount++
      totalLossAmount += Math.abs(rev - cost)
    } else if (profitCol && prof < 0) {
      lossCount++
      totalLossAmount += Math.abs(prof)
    }

    if (stockCol) {
      const stock = toNum(r[stockCol])
      if (volCol && stock < vol) stockoutRiskCount++
      if (stock < 100 && vol > 1000) criticalStockoutCount++
      if (stock > 400 && vol < 400) overstockCount++
      if (leadCol) {
        const lt = toNum(r[leadCol])
        if (lt >= 7 && stock < 150) leadTimeRiskCount++
      }
    }

    if (catCol && r[catCol] !== null && String(r[catCol]).trim() !== '') {
      const key = String(r[catCol]).trim()
      const curr = catStats.get(key) || { count: 0, volume: 0, revenue: 0, profit: 0, priceSum: 0, lossCount: 0 }
      curr.count++
      curr.volume += vol
      curr.revenue += rev
      curr.profit += prof
      curr.priceSum += price
      if (priceCol && costCol && price < unitCost) curr.lossCount++
      catStats.set(key, curr)
    }

    if (locCol && r[locCol] !== null && String(r[locCol]).trim() !== '') {
      const key = String(r[locCol]).trim()
      const curr = locStats.get(key) || { count: 0, volume: 0, revenue: 0, profit: 0, priceSum: 0, lossCount: 0 }
      curr.count++
      curr.volume += vol
      curr.revenue += rev
      curr.profit += prof
      curr.priceSum += price
      if (priceCol && costCol && price < unitCost) curr.lossCount++
      locStats.set(key, curr)
    }
  }

  const kpis: SmartKpi[] = []
  const widgets: SmartChartWidget[] = []
  const insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = []
  const isFinancialDataset = totalRevenue > 0 || Boolean(costCol) || Boolean(profitCol)

  const numericCols: Array<{ name: string; sum: number; avg: number; max: number; min: number }> = []
  const categoricalCols: Array<{
    name: string
    counts: Array<[string, number]>
    uniqueCount: number
  }> = []

  for (const col of columnNames) {
    if (isIdentifierColumn(col)) continue

    const nonNullVals = rows
      .map((r) => r[col])
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
    if (nonNullVals.length === 0) continue

    const numRatio = nonNullVals.filter((v) => isNumericValue(v)).length / nonNullVals.length
    if (numRatio >= 0.8) {
      const nums = nonNullVals.map((v) => toNum(v))
      const sum = nums.reduce((a, b) => a + b, 0)
      const avg = sum / nums.length
      const max = Math.max(...nums)
      const min = Math.min(...nums)
      numericCols.push({ name: col, sum, avg, max, min })
    } else {
      const freq = new Map<string, number>()
      nonNullVals.forEach((v) => {
        const k = String(v).trim()
        freq.set(k, (freq.get(k) || 0) + 1)
      })
      if (freq.size >= 2 && freq.size <= Math.max(15, Math.floor(rowCount * 0.6))) {
        const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])
        categoricalCols.push({ name: col, counts: sorted, uniqueCount: freq.size })
      }
    }
  }

  if (isFinancialDataset) {
    if (totalRevenue > 0) {
      kpis.push({
        title: isAr ? 'إجمالي الإيرادات' : 'Total Revenue',
        value: fmtNum(totalRevenue, 0),
        change: totalVolume > 0 ? `${fmtNum(totalVolume, 0)} ${isAr ? 'وحدة' : 'units'}` : `${fmtNum(rowCount)} ${isAr ? 'سجل' : 'rows'}`,
        isNegative: false,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'trend',
      })
    }

    if (costCol || profitCol) {
      const marginPct = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : '0.0'
      kpis.push({
        title: isAr ? 'صافي الربح الإجمالي' : 'Net Profit',
        value: fmtNum(totalProfit, 0),
        change: `${isAr ? 'هامش' : 'Margin'} ${marginPct}%`,
        isNegative: totalProfit < 0,
        sparkline: 'M2 26 L22 21 L44 13 L62 15 L78 3',
        icon: 'award',
      })
    }

    if (lossCount > 0) {
      const lossPct = ((lossCount / rowCount) * 100).toFixed(1)
      kpis.push({
        title: isAr ? 'خسائر البيع تحت التكلفة' : 'Pricing Loss Leakage',
        value: `-${fmtNum(totalLossAmount, 0)}`,
        change: `${lossCount} ${isAr ? 'صفقة خاسرة' : 'loss rows'} (${lossPct}%)`,
        isNegative: true,
        sparkline: 'M2 6 L20 12 L40 16 L60 22 L78 27',
        icon: 'target',
      })
    }

    if (stockCol && stockoutRiskCount > 0) {
      const stockRiskPct = ((stockoutRiskCount / rowCount) * 100).toFixed(1)
      kpis.push({
        title: isAr ? 'مخاطر عجز المخزون' : 'Stockout Risk Rate',
        value: `${stockRiskPct}%`,
        change: `${stockoutRiskCount} ${isAr ? 'حالة عجز' : 'deficit days'}`,
        isNegative: Number(stockRiskPct) > 30,
        sparkline: 'M2 20 L25 18 L45 12 L65 8 L78 4',
        icon: 'layers',
      })
    }
  } else {
    // 3. وضع البيانات الإدارية / HR / العامة
    kpis.push({
      title: isAr ? 'إجمالي السجلات المحللة' : 'Total Analyzed Records',
      value: fmtNum(rowCount),
      change: `${columnCount} ${isAr ? 'أعمدة بيانات' : 'data fields'}`,
      isNegative: false,
      sparkline: 'M2 22 L22 17 L42 15 L60 9 L78 4',
      icon: 'layers',
    })

    if (numericCols[0]) {
      const nc = numericCols[0]
      kpis.push({
        title: isAr ? `متوسط (${nc.name})` : `Avg ${nc.name}`,
        value: fmtNum(nc.avg, nc.avg < 100 ? 1 : 0),
        change: `${isAr ? 'الأعلى' : 'Max'}: ${fmtNum(nc.max, 0)}`,
        isNegative: false,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'trend',
      })
    }

    categoricalCols.slice(0, 3).forEach((cc, idx) => {
      if (kpis.length >= 4) return
      const top = cc.counts[0]!
      const pct = Math.round((top[1] / rowCount) * 100)
      kpis.push({
        title: isAr ? `أعلى فئة في (${cc.name})` : `Top in (${cc.name})`,
        value: `${pct}%`,
        change: `${top[0]} (${top[1]} ${isAr ? 'سجل' : 'rows'})`,
        isNegative: pct >= 85,
        sparkline: idx === 0 ? 'M2 26 L22 21 L44 13 L62 15 L78 3' : 'M2 20 L25 18 L45 12 L65 8 L78 4',
        icon: idx === 0 ? 'award' : 'target',
      })
    })
  }

  if (kpis.length < 4) {
    const completenessVal = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
    kpis.push({
      title: isAr ? 'جودة واكتمال البيانات' : 'Data Completeness',
      value: `${completenessVal}%`,
      change: missingValuesCount === 0 ? (isAr ? 'بيانات مكتملة 100%' : 'Zero missing cells') : `${missingValuesCount} ${isAr ? 'خانات فارغة' : 'empty cells'}`,
      isNegative: Number(completenessVal) < 85,
      sparkline: 'M2 22 L22 17 L42 15 L60 9 L78 4',
      icon: 'award',
    })
  }

  const completenessPct = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
  insights.push({
    title: isAr ? `اكتمال البيانات بنسبة ${completenessPct}%` : `Data Completeness: ${completenessPct}%`,
    description: isAr
      ? `تم فحص (${fmtNum(rowCount)}) سجل عبر (${columnCount}) أعمدة بنجاح، مما يضمن موثوقية عالية للقرارات المبنية على هذا التقرير.`
      : `Analyzed (${fmtNum(rowCount)}) records across (${columnCount}) columns with ${completenessPct}% completeness.`,
    severity: 'positive',
  })

  if (lossCount > 0) {
    const lossPct = ((lossCount / rowCount) * 100).toFixed(1)
    insights.push({
      title: isAr ? `خطر مالي: ${lossPct}% من الصفقات تُباع بالخسارة` : `Financial Risk: ${lossPct}% Loss-Making Sales`,
      description: isAr
        ? `يوجد ${fmtNum(lossCount)} عملية بيع بسعر أقل من تكلفة المورد، مما تسبب في نزيف مالي مباشر بقيمة ${fmtNum(totalLossAmount, 2)}. التوصية: مراجعة قوائم الأسعار فوراً ووضع حد أدنى لهامش الربح لمنع البيع تحت التكلفة.`
        : `Detected ${fmtNum(lossCount)} transactions sold below supplier cost, causing a direct loss of ${fmtNum(totalLossAmount, 2)}. Recommendation: Enforce minimum margin rules in pricing.`,
      severity: 'danger',
    })
  }

  if (stockCol && stockoutRiskCount > 0) {
    const stockRiskPct = ((stockoutRiskCount / rowCount) * 100).toFixed(1)
    insights.push({
      title: isAr ? `تنبيه مخزون: عجز التغطية في ${stockRiskPct}% من الحالات` : `Inventory Alert: Stock Deficit in ${stockRiskPct}% of Days`,
      description: isAr
        ? `رصيد المخزون أقل من حجم الطلب في ${fmtNum(stockoutRiskCount)} سجل (منها ${criticalStockoutCount} حالة حرجة و${leadTimeRiskCount} حالة تتأخر فيها التوريدات لأكثر من 7 أيام)، بجانب ${overstockCount} حالة بضاعة راكدة. التوصية: رفع حد إعادة الطلب للأصناف سريعة الدوران وتصريف المخزون الراكد بعروض.`
        : `Stock levels fell below demand in ${fmtNum(stockoutRiskCount)} records (${criticalStockoutCount} critical, ${leadTimeRiskCount} high lead-time >= 7 days) plus ${overstockCount} overstock items. Recommendation: Adjust reorder points immediately.`,
      severity: 'danger',
    })
  }

  if (isFinancialDataset && catStats.size > 0) {
    const sortedByProfit = Array.from(catStats.entries()).sort((a, b) => b[1].profit - a[1].profit)
    const sortedByCount = Array.from(catStats.entries()).sort((a, b) => b[1].count - a[1].count)
    const topProfitCat = sortedByProfit[0]!
    const lowProfitCat = sortedByProfit[sortedByProfit.length - 1]!
    const topCountCat = sortedByCount[0]!
    const topSharePct = Math.round((topCountCat[1].count / rowCount) * 100)

    widgets.push({
      id: 'cat-donut',
      chartType: 'donut_share',
      title: isAr ? `توزيع الحصص حسب (${catCol})` : `Share Distribution by (${catCol})`,
      subtitle: isAr
        ? `استحواذ فئة (${topCountCat[0]}) على ${topSharePct}% من إجمالي العمليات`
        : `(${topCountCat[0]}) accounts for ${topSharePct}% of total records`,
      primaryLabel: topCountCat[0],
      primaryCount: topCountCat[1].count,
      secondaryCount: rowCount - topCountCat[1].count,
      percentage: topSharePct,
    })

    if (sortedByProfit.length >= 2) {
      const diffPct =
        lowProfitCat[1].profit > 0
          ? Math.round(((topProfitCat[1].profit - lowProfitCat[1].profit) / lowProfitCat[1].profit) * 100)
          : 100

      widgets.push({
        id: 'cat-profit-comp',
        chartType: 'comparison_bar',
        title: isAr
          ? `مقارنة صافي الربح: ${topProfitCat[0]} مقابل ${lowProfitCat[0]}`
          : `Net Profit: ${topProfitCat[0]} vs ${lowProfitCat[0]}`,
        subtitle: isAr
          ? `الفارق في صافي الأرباح المحققة بين أعلى وأقل فئة`
          : `Net profit gap between highest and lowest category`,
        items: [
          { label: topProfitCat[0], value: Math.round(topProfitCat[1].profit) },
          { label: lowProfitCat[0], value: Math.round(lowProfitCat[1].profit) },
        ],
        changePct: `+${diffPct}%`,
        isNegative: false,
      })

      insights.push({
        title: isAr
          ? `أداء الفئات: (${topProfitCat[0]}) الأعلى ربحية`
          : `Category Performance: (${topProfitCat[0]}) Leads Profit`,
        description: isAr
          ? `تتصدر فئة '${topProfitCat[0]}' صافي الأرباح بقيمة ${fmtNum(topProfitCat[1].profit, 0)} (متوسط سعر ${fmtNum(topProfitCat[1].priceSum / topProfitCat[1].count, 2)})، بينما سجلت '${lowProfitCat[0]}' أقل ربحية بقيمة ${fmtNum(lowProfitCat[1].profit, 0)} بسبب وجود ${lowProfitCat[1].lossCount} صفقة خاسرة. التوصية: ضبط تسعير فئة '${lowProfitCat[0]}' وتوجيه المخزون نحو '${topProfitCat[0]}'.`
          : `'${topProfitCat[0]}' generated the highest net profit (${fmtNum(topProfitCat[1].profit, 0)}), while '${lowProfitCat[0]}' lagged at ${fmtNum(lowProfitCat[1].profit, 0)} with ${lowProfitCat[1].lossCount} loss rows. Recommendation: Reprice '${lowProfitCat[0]}' items.`,
        severity: 'positive',
      })
    }

    widgets.unshift({
      id: 'cat-trajectory',
      chartType: 'trend_line',
      title: isAr ? `مقارنة الإيرادات وصافي الربح حسب الفئات (${catCol})` : `Revenue vs Net Profit by (${catCol})`,
      subtitle: isAr ? 'مقارنة إجمالي الإيرادات وصافي الربح لكل فئة منتجات' : 'Total revenue vs net profit across product categories',
      points: sortedByProfit.map(([name, st]) => ({
        label: name,
        actual: Math.round(st.revenue),
        benchmark: Math.round(st.profit),
      })),
      changePct: `${catStats.size} ${isAr ? 'فئات' : 'categories'}`,
      isNegative: false,
    })
  }

  if (isFinancialDataset && locStats.size > 0) {
    const sortedLocs = Array.from(locStats.entries()).sort((a, b) => b[1].profit - a[1].profit)
    const topLoc = sortedLocs[0]!
    const lowLoc = sortedLocs[sortedLocs.length - 1]!
    const topLocShare = Math.round((topLoc[1].count / rowCount) * 100)

    widgets.push({
      id: 'loc-donut',
      chartType: 'donut_share',
      title: isAr ? `توزيع الحصص حسب المناطق (${locCol})` : `Share Distribution by (${locCol})`,
      subtitle: isAr
        ? `استحواذ منطقة (${topLoc[0]}) على ${topLocShare}% من إجمالي العمليات`
        : `(${topLoc[0]}) accounts for ${topLocShare}% of total records`,
      primaryLabel: topLoc[0],
      primaryCount: topLoc[1].count,
      secondaryCount: rowCount - topLoc[1].count,
      percentage: topLocShare,
    })

    if (sortedLocs.length >= 2) {
      const diffPct =
        lowLoc[1].profit > 0
          ? Math.round(((topLoc[1].profit - lowLoc[1].profit) / lowLoc[1].profit) * 100)
          : 100

      widgets.push({
        id: 'loc-profit-comp',
        chartType: 'comparison_bar',
        title: isAr
          ? `مقارنة أرباح المناطق: ${topLoc[0]} مقابل ${lowLoc[0]}`
          : `Location Profit: ${topLoc[0]} vs ${lowLoc[0]}`,
        subtitle: isAr
          ? `مقارنة صافي الربح المحقق بين أعلى منطقة وأقل منطقة`
          : `Net profit comparison between top and bottom regions`,
        items: [
          { label: topLoc[0], value: Math.round(topLoc[1].profit) },
          { label: lowLoc[0], value: Math.round(lowLoc[1].profit) },
        ],
        changePct: `+${diffPct}%`,
        isNegative: false,
      })

      const topMargin = topLoc[1].revenue > 0 ? ((topLoc[1].profit / topLoc[1].revenue) * 100).toFixed(1) : '0'
      const lowMargin = lowLoc[1].revenue > 0 ? ((lowLoc[1].profit / lowLoc[1].revenue) * 100).toFixed(1) : '0'

      insights.push({
        title: isAr
          ? `تحليل المناطق: (${topLoc[0]}) تتصدر بهوامش ربح ${topMargin}%`
          : `Regional Analysis: (${topLoc[0]}) Leads with ${topMargin}% Margin`,
        description: isAr
          ? `حققت منطقة '${topLoc[0]}' أعلى صافي ربح بقيمة ${fmtNum(topLoc[1].profit, 0)} (هامش ${topMargin}%)، بينما انخفض هامش الربح في منطقة '${lowLoc[0]}' إلى ${lowMargin}% بإجمالي ربح ${fmtNum(lowLoc[1].profit, 0)}. التوصية: تقليل الخصومات العشوائية وتحسين تكاليف النقل في منطقة '${lowLoc[0]}'.`
          : `'${topLoc[0]}' led net profit at ${fmtNum(topLoc[1].profit, 0)} (${topMargin}% margin), whereas '${lowLoc[0]}' dropped to ${lowMargin}% margin. Recommendation: Audit discounting in '${lowLoc[0]}'.`,
        severity: 'warning',
      })
    }
  }

  if (!isFinancialDataset && categoricalCols.length > 0) {
    const primaryCat = categoricalCols[0]!
    const avgCount = Math.round(rowCount / primaryCat.counts.length)

    widgets.push({
      id: 'general-cat-trend',
      chartType: 'trend_line',
      title: isAr ? `توزيع الأعداد عبر فئات (${primaryCat.name})` : `Count Distribution across (${primaryCat.name})`,
      subtitle: isAr
        ? `مقارنة العدد الفعلي لكل فئة مقابل المتوسط العام (${avgCount} سجل)`
        : `Actual count per category vs overall average (${avgCount} records)`,
      points: primaryCat.counts.slice(0, 8).map(([label, count]) => ({
        label,
        actual: count,
        benchmark: avgCount,
      })),
      changePct: `${primaryCat.uniqueCount} ${isAr ? 'فئات' : 'categories'}`,
      isNegative: false,
    })

    categoricalCols.slice(0, 4).forEach((cc, colIdx) => {
      const topItem = cc.counts[0]!
      const lowItem = cc.counts[cc.counts.length - 1]!
      const topPct = Math.round((topItem[1] / rowCount) * 100)
      const diffPct = lowItem[1] > 0 ? Math.round(((topItem[1] - lowItem[1]) / lowItem[1]) * 100) : 100

      widgets.push({
        id: `cat-donut-${colIdx}`,
        chartType: 'donut_share',
        title: isAr ? `توزيع السجلات حسب (${cc.name})` : `Distribution by (${cc.name})`,
        subtitle: isAr
          ? `تمثل شريحة (${topItem[0]}) نسبة ${topPct}% (${topItem[1]} سجل) من الإجمالي`
          : `(${topItem[0]}) represents ${topPct}% (${topItem[1]} records) of total`,
        primaryLabel: topItem[0],
        primaryCount: topItem[1],
        secondaryCount: rowCount - topItem[1],
        percentage: topPct,
      })

      if (cc.counts.length >= 2) {
        widgets.push({
          id: `cat-comp-${colIdx}`,
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة (${cc.name}): ${topItem[0]} مقابل ${lowItem[0]}`
            : `Comparison (${cc.name}): ${topItem[0]} vs ${lowItem[0]}`,
          subtitle: isAr
            ? `الفارق بين الفئة الأعلى (${topItem[1]} سجل) والأقل (${lowItem[1]} سجل)`
            : `Variance between highest (${topItem[1]}) and lowest (${lowItem[1]})`,
          items: [
            { label: topItem[0], value: topItem[1] },
            { label: lowItem[0], value: lowItem[1] },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })
      }

      const isHighConcentration = topPct >= 80
      insights.push({
        title: isAr
          ? isHighConcentration
            ? `تركّز مرتفع في (${cc.name}): هيمنة '${topItem[0]}' بنسبة ${topPct}%`
            : `توزيع (${cc.name}): '${topItem[0]}' في الصدارة بنسبة ${topPct}%`
          : isHighConcentration
            ? `High Concentration in (${cc.name}): '${topItem[0]}' at ${topPct}%`
            : `Distribution of (${cc.name}): '${topItem[0]}' Leads (${topPct}%)`,
        description: isAr
          ? `تستحوذ فئة '${topItem[0]}' على ${topItem[1]} سجل (${topPct}% من الإجمالي)، بينما سجلت '${lowItem[0]}' الحد الأدنى بواقع ${lowItem[1]} سجل عبر ${cc.uniqueCount} فئات مسجلة. التوصية: ${
              isHighConcentration
                ? `مراجعة التوازن الهيكلي في (${cc.name}) لتقليل الاعتماد المفرط على '${topItem[0]}' وتعزيز الفئات الأقل تمثيلاً.`
                : `توجيه الموارد وبرامج التطوير بما يتناسب مع التوزيع الفعلي عبر فئات (${cc.name}).`
            }`
          : `'${topItem[0]}' accounts for ${topItem[1]} records (${topPct}%), while '${lowItem[0]}' had ${lowItem[1]} across ${cc.uniqueCount} segments. Recommendation: ${
              isHighConcentration
                ? `Rebalance (${cc.name}) structure to avoid over-reliance on '${topItem[0]}'.`
                : `Align resource allocation with actual segment distribution across (${cc.name}).`
            }`,
        severity: isHighConcentration ? 'danger' : 'warning',
      })
    })

    const summaryBars: Array<{ label: string; value: number; pct: number; isNegative: boolean }> = []
    categoricalCols.slice(0, 4).forEach((cc) => {
      const top = cc.counts[0]!
      const pct = Math.round((top[1] / rowCount) * 100)
      summaryBars.push({
        label: `${cc.name}: ${top[0]}`,
        value: top[1],
        pct,
        isNegative: pct >= 85,
      })
    })

    if (summaryBars.length > 0) {
      widgets.push({
        id: 'general-summary-bars',
        chartType: 'metric_distribution',
        title: isAr ? 'ملخص الفئات الأكثر تمثيلاً في الملف' : 'Top Segments Summary Across Columns',
        subtitle: isAr ? 'نسبة وعدد السجلات للفئة الأولى في كل عمود' : 'Record count and share of the leading segment per column',
        metrics: summaryBars,
      })
    }
  }

  if (isFinancialDataset) {
    const summaryBars: Array<{ label: string; value: number; pct: number; isNegative: boolean }> = []
    if (totalRevenue > 0) summaryBars.push({ label: isAr ? 'إجمالي الإيرادات' : 'Total Revenue', value: Math.round(totalRevenue), pct: 100, isNegative: false })
    if (totalCost > 0) summaryBars.push({ label: isAr ? 'إجمالي تكلفة الموردين' : 'Total Supplier Cost', value: Math.round(totalCost), pct: Math.min(100, Math.round((totalCost / Math.max(totalRevenue, 1)) * 100)), isNegative: false })
    if (totalProfit !== 0) summaryBars.push({ label: isAr ? 'صافي الربح المحقق' : 'Net Profit', value: Math.round(totalProfit), pct: Math.min(100, Math.max(10, Math.round((Math.abs(totalProfit) / Math.max(totalRevenue, 1)) * 100))), isNegative: totalProfit < 0 })
    if (totalLossAmount > 0) summaryBars.push({ label: isAr ? 'خسائر البيع تحت التكلفة' : 'Loss Leakage (Below Cost)', value: Math.round(totalLossAmount), pct: Math.min(100, Math.max(10, Math.round((totalLossAmount / Math.max(totalRevenue, 1)) * 100))), isNegative: true })

    if (summaryBars.length > 0) {
      widgets.push({
        id: 'financial-summary-bars',
        chartType: 'metric_distribution',
        title: isAr ? 'الملخص المالي الشامل للمشروع' : 'Executive Financial Breakdown',
        subtitle: isAr ? 'مقارنة الإيرادات والتكاليف وصافي الربح وخسائر التسعير' : 'Comparison of revenue, supplier cost, net profit, and loss leakage',
        metrics: summaryBars,
      })
    }
  }

  // إضافة قراءة نصية شاملة لكل مؤشرات ورسوم الداشبورد في أعلى التقرير لأي نوع ملف
  if (kpis.length > 0) {
    const kpiSummaryLines = kpis
      .map((k) => `• ${k.title}: ${k.value} (${k.change})`)
      .join('\n')

    const chartSummaryLines = widgets
      .filter((w) => w.chartType === 'donut_share' || w.chartType === 'comparison_bar')
      .slice(0, 3)
      .map((w) => `• ${w.title}: ${w.subtitle}`)
      .join('\n')

    insights.unshift({
      title: isAr
        ? 'الملخص التنفيذي للوحة التحكم: قراءة شاملة للمؤشرات والرسوم البيانية'
        : 'Executive Dashboard Summary: Complete Readout of KPIs & Charts',
      description: isAr
        ? `يُلخّص هذا القسم أهم الأرقام والمقارنات المعروضة في لوحة التحكم بلغة تنفيذية مباشرة:\n${kpiSummaryLines}${chartSummaryLines ? `\n${chartSummaryLines}` : ''}`
        : `Plain-language executive readout of all dashboard KPIs and visual comparisons:\n${kpiSummaryLines}${chartSummaryLines ? `\n${chartSummaryLines}` : ''}`,
      severity: 'positive',
    })
  }

  return {
    rowCount,
    columnCount,
    columnNames,
    sampleRows,
    kpis: kpis.slice(0, 4),
    widgets,
    insights: sanitizeInsights(insights),
  }
}