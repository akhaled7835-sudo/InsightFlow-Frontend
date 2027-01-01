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

function normalizeColName(col: string): string {
  return col
    .trim()
    .toLowerCase()
    .replace(/[\s\-_/\\()]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function findColumn(cols: string[], patterns: RegExp[]): string | undefined {
  for (const pat of patterns) {
    const found = cols.find((c) => pat.test(c.trim()) || pat.test(normalizeColName(c)))
    if (found) return found
  }
  return undefined
}

function toNum(val: any): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (typeof val === 'string') {
    const cleaned = val
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[,$\s%]/g, '')
    if (cleaned === '' || cleaned === '-' || cleaned === '—' || /^n\/a$/i.test(cleaned)) return 0
    const parsed = parseFloat(cleaned)
    return isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function isNumericValue(val: any): boolean {
  if (val === null || val === undefined || String(val).trim() === '') return false
  if (typeof val === 'number') return !isNaN(val)
  const cleaned = String(val)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,$\s%]/g, '')
  return cleaned !== '' && cleaned !== '-' && !isNaN(Number(cleaned))
}

function isIdentifierColumn(colName: string): boolean {
  const norm = normalizeColName(colName)
  return /^(id|serial|seq|no|number|code|phone|mobile|tel|ssn|national_id|emp_id|employee_id|staff_id|projectid|project_id|order_id|batch_id|work_order|lot_no|item_no|boq_code)$|_id$|_code$|_no$|مسلسل|المسلسل|تسلسل|التسلسل|هاتف|الهاتف|موبايل|الموبايل|تليفون|الرقم_الوظيفي|رقم_وظيفي|رقم_الموظف|كود|الكود|رقم_البند|كود_البند|الرقم_القومي|رقم_قومي|بطاقة|أمر_التشغيل|امر_التشغيل|رقم_التشغيلة|رقم_اللوط/i.test(
    norm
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

/**
 * تنظيف ذكي لملفات Excel الصناعية والهندسية والمحاسبية:
 * 1. اكتشاف صف العناوين الحقيقي (حتى لو سبقته صفوف اسم الشركة/المشروع أو التاريخ).
 * 2. استبعاد الصفوف الفارغة تماماً وصفوف الإجمالي (Total / الإجمالي / المجموع) لمنع تضاعف الأرقام.
 */
function parseAndCleanSheet(sheet: XLSX.WorkSheet): Array<Record<string, any>> {
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null })
  if (!Array.isArray(matrix) || matrix.length === 0) return []

  let headerRowIdx = 0
  let bestScore = -1
  const scanLimit = Math.min(matrix.length, 15)

  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i]
    if (!Array.isArray(row)) continue
    const nonEmpty = row.filter((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')
    const textCells = nonEmpty.filter((cell) => typeof cell === 'string' && isNaN(Number(cell.trim())))
    const score = textCells.length * 2 + nonEmpty.length
    if (nonEmpty.length >= 2 && score > bestScore) {
      bestScore = score
      headerRowIdx = i
    }
  }

  const rawHeaders = (matrix[headerRowIdx] || []).map((h, idx) => {
    const clean = h !== null && h !== undefined ? String(h).trim() : ''
    return clean || `Column_${idx + 1}`
  })

  const seenHeaders = new Map<string, number>()
  const headers = rawHeaders.map((h) => {
    const count = seenHeaders.get(h) || 0
    seenHeaders.set(h, count + 1)
    return count === 0 ? h : `${h}_${count + 1}`
  })

  const cleanedRows: Array<Record<string, any>> = []
  const totalRowRegex = /^(total|grand\s*total|sub\s*total|sum|الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|مجموع|الجملة|الإجمالى|الاجمالى)$/i

  for (let rIdx = headerRowIdx + 1; rIdx < matrix.length; rIdx++) {
    const rawRow = matrix[rIdx]
    if (!Array.isArray(rawRow)) continue

    const nonEmptyCells = rawRow.filter(
      (cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''
    )
    if (nonEmptyCells.length === 0) continue

    const isTotalRow = nonEmptyCells.slice(0, 3).some((cell) => {
      const s = String(cell).trim()
      return totalRowRegex.test(s) || /^(إجمالي|اجمالي|total)\s+/i.test(s)
    })
    if (isTotalRow) continue

    const record: Record<string, any> = {}
    headers.forEach((h, cIdx) => {
      record[h] = rawRow[cIdx] !== undefined ? rawRow[cIdx] : null
    })
    cleanedRows.push(record)
  }

  return cleanedRows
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

  const rows = parseAndCleanSheet(sheet)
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
  // 1. وضع مصانع الغزل والنسيج والإنتاج الصناعي (Textile & Manufacturing)
  // =========================================================================
  const prodQtyCol = findColumn(columnNames, [
    /production_count|produced_qty|actual_output|output_qty|production_qty|good_qty|net_production|first_grade|1st_grade|finished_qty|meters_produced|net_weight|كمية_الإنتاج|الانتاج_الفعلي|الإنتاج_الفعلي|كمية_الانتاج|إنتاج_تام|انتاج_تام|المنتج_التام|فرز_أول|فرز_اول|الفرز_الأول|الفرز_الاول|الوزن_الصافي|المتر_المنتج|الأمتار_المنتجة|كمية_المنتج/i,
  ])
  const targetQtyCol = findColumn(columnNames, [
    /target_qty|planned_qty|target_output|planned_production|standard_output|الكمية_المستهدفة|المستهدف|الإنتاج_المخطط|الانتاج_المخطط|الإنتاج_المستهدف|الانتاج_المستهدف|الكمية_المخططة/i,
  ])
  const scrapCol = findColumn(columnNames, [
    /defect_count|defective_product|scrap|waste|reject|b_grade|second_grade|2nd_grade|defect|rework|هالك|الهالك|عوادم|العوادم|عادم|العادم|فرز_ثاني|الفرز_الثاني|فرز_تاني|تالف|معيب|اسطبة|الاسطبة|كناسة|فاقد|الفاقد/i,
  ])
  const rawMatCol = findColumn(columnNames, [
    /raw_material|yarn_used|cotton_input|input_qty|yarn_consumed|material_used|كمية_الخامات|الخامات_المستخدمة|الغزل_المستخدم|وزن_الخام|الخام_المنصرف|كمية_الغزل/i,
  ])
  const stdCostCol = findColumn(columnNames, [
    /standard_cost|std_cost|planned_cost|target_cost|التكلفة_المعيارية|تكلفة_معيارية|التكلفة_التقديرية/i,
  ])
  const actMfgCostCol = findColumn(columnNames, [
    /actual_cost|production_cost|manufacturing_cost|material_cost|operating_cost|total_cost|التكلفة_الفعلية|تكلفة_الإنتاج|تكلفة_الانتاج|تكلفة_التشغيل|إجمالي_التكلفة|اجمالي_التكلفة/i,
  ])
  const machineCol = columnNames.find((c) => {
    const norm = normalizeColName(c)
    if (/speed|rpm|temp|humid|energy|kwh|usage|rate|count|defect|سرعة|حرارة|رطوبة|طاقة/i.test(norm)) {
      return false
    }
    return (
      /machine|loom|line|spindle|frame|equipment|ماكينة|الماكينة|مكنة|المكنة|نول|النول|الأنوال|خط_الإنتاج|خط_الانتاج|خط|الخط|صالة/i.test(
        c.trim()
      ) || /machine|loom|line|spindle|frame|equipment/i.test(norm)
    )
  })
  const shiftCol = findColumn(columnNames, [/shift|وردية|الوردية|الورديه|نوبتجية/i])
  const fabricCol = findColumn(columnNames, [
    /fabric|yarn_type|yarn_count|product_type|weave|sku|item|article|نوع_القماش|القماش|نوع_الغزل|نمرة_الغزل|نمرة_الخيط|الصنف|المنتج|الخامة|التركيب_النسجي/i,
  ])
  const downtimeCol = findColumn(columnNames, [
    /downtime|stop_minutes|stoppage|idle_time|breakdown|أعطال|اعطال|توقف|التوقف|ساعات_التوقف|دقائق_التوقف|زمن_التوقف/i,
  ])

  if (prodQtyCol && (scrapCol || machineCol || shiftCol || rawMatCol || targetQtyCol)) {
    let totalProduced = 0
    let totalTarget = 0
    let totalScrap = 0
    let totalRawInput = 0
    let totalStdCost = 0
    let totalActCost = 0
    let totalDowntime = 0

    const byMachine = new Map<string, { count: number; produced: number; target: number; scrap: number; downtime: number }>()
    const byShift = new Map<string, { count: number; produced: number; target: number; scrap: number }>()
    const byFabric = new Map<string, { count: number; produced: number; scrap: number; actCost: number; stdCost: number }>()

    for (const r of rows) {
      const prod = toNum(r[prodQtyCol])
      const targ = targetQtyCol ? toNum(r[targetQtyCol]) : prod
      const scrap = scrapCol ? toNum(r[scrapCol]) : 0
      const rawIn = rawMatCol ? toNum(r[rawMatCol]) : prod + scrap
      const sCost = stdCostCol ? toNum(r[stdCostCol]) : 0
      const aCost = actMfgCostCol ? toNum(r[actMfgCostCol]) : 0
      const down = downtimeCol ? toNum(r[downtimeCol]) : 0

      totalProduced += prod
      totalTarget += targ
      totalScrap += scrap
      totalRawInput += rawIn
      totalStdCost += sCost
      totalActCost += aCost
      totalDowntime += down

      if (machineCol && r[machineCol] !== null && String(r[machineCol]).trim() !== '') {
        const key = String(r[machineCol]).trim()
        const curr = byMachine.get(key) || { count: 0, produced: 0, target: 0, scrap: 0, downtime: 0 }
        curr.count++
        curr.produced += prod
        curr.target += targ
        curr.scrap += scrap
        curr.downtime += down
        byMachine.set(key, curr)
      }

      if (shiftCol && r[shiftCol] !== null && String(r[shiftCol]).trim() !== '') {
        const key = String(r[shiftCol]).trim()
        const curr = byShift.get(key) || { count: 0, produced: 0, target: 0, scrap: 0 }
        curr.count++
        curr.produced += prod
        curr.target += targ
        curr.scrap += scrap
        byShift.set(key, curr)
      }

      if (fabricCol && r[fabricCol] !== null && String(r[fabricCol]).trim() !== '') {
        const key = String(r[fabricCol]).trim()
        const curr = byFabric.get(key) || { count: 0, produced: 0, scrap: 0, actCost: 0, stdCost: 0 }
        curr.count++
        curr.produced += prod
        curr.scrap += scrap
        curr.actCost += aCost
        curr.stdCost += sCost
        byFabric.set(key, curr)
      }
    }

    const totalOutputPlusScrap = totalProduced + totalScrap
    const scrapRatePct = totalOutputPlusScrap > 0 ? ((totalScrap / totalOutputPlusScrap) * 100).toFixed(1) : '0.0'
    const cleanScrapRate = String(scrapRatePct).replace(/%/g, '')
    const efficiencyPct = totalTarget > 0 ? ((totalProduced / totalTarget) * 100).toFixed(1) : '100.0'
    const costVariance = totalActCost - totalStdCost
    const costVarPct = totalStdCost > 0 ? ((costVariance / totalStdCost) * 100).toFixed(1) : '0.0'

    const avgUnitCost = totalProduced > 0 && totalActCost > 0 ? totalActCost / totalProduced : 0
    const scrapFinancialLoss = totalScrap * avgUnitCost

    const kpis: SmartKpi[] = [
      {
        title: isAr ? 'إجمالي الإنتاج التام (الفرز الأول)' : 'Net First-Grade Output',
        value: fmtNum(totalProduced, 0),
        change: `${efficiencyPct}% ${isAr ? 'من المستهدف' : 'of target'}`,
        isNegative: Number(efficiencyPct) < 85,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'layers',
      },
      {
        title: isAr ? 'نسبة الهالك والفرز الثاني' : 'Scrap & B-Grade Rate',
        value: `${cleanScrapRate}%`,
        change: `${fmtNum(totalScrap, 0)} ${isAr ? 'وحدة/كجم عوادم' : 'scrap units'}`,
        isNegative: Number(cleanScrapRate) > 4.0,
        sparkline: 'M2 8 L20 14 L40 18 L60 22 L78 27',
        icon: 'target',
      },
    ]

    if (totalActCost > 0) {
      kpis.push({
        title: isAr ? 'إجمالي تكلفة التشغيل والخامات' : 'Total Manufacturing Cost',
        value: fmtNum(totalActCost, 0),
        change:
          totalStdCost > 0
            ? `${Number(costVarPct) >= 0 ? '+' : ''}${costVarPct}% ${isAr ? 'عن المعياري' : 'vs std'}`
            : scrapFinancialLoss > 0
              ? `${isAr ? 'هالك بقيمة' : 'Scrap loss'} ${fmtNum(scrapFinancialLoss, 0)}`
              : `${fmtNum(rowCount)} ${isAr ? 'أمر تشغيل' : 'batches'}`,
        isNegative: costVariance > 0,
        sparkline: 'M2 24 L22 18 L44 12 L62 10 L78 4',
        icon: 'trend',
      })
    }

    if (kpis.length < 4) {
      kpis.push({
        title: isAr ? 'كفاءة خطوط الإنتاج (OEE)' : 'Line Efficiency Rate',
        value: `${efficiencyPct}%`,
        change:
          totalDowntime > 0
            ? `${fmtNum(totalDowntime, 0)} ${isAr ? 'دقيقة توقف' : 'downtime mins'}`
            : `${fmtNum(rowCount)} ${isAr ? 'تشغيلة' : 'runs'}`,
        isNegative: Number(efficiencyPct) < 85,
        sparkline: 'M2 22 L22 17 L42 15 L60 9 L78 4',
        icon: 'award',
      })
    }

    const widgets: SmartChartWidget[] = []
    const insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = []

    const completenessPct = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
    insights.push({
      title: isAr ? `اكتمال سجلات الإنتاج والجودة بنسبة ${completenessPct}%` : `Production Log Completeness: ${completenessPct}%`,
      description: isAr
        ? `تم تحليل (${fmtNum(rowCount)}) أمر تشغيل ووردية عبر (${columnCount}) مؤشر صناعي لقياس الهالك، كفاءة الأنوال/الماكينات، وتكلفة التشغيل.`
        : `Analyzed (${fmtNum(rowCount)}) production runs across (${columnCount}) manufacturing metrics for scrap, loom efficiency, and cost.`,
      severity: 'positive',
    })

    if (totalScrap > 0) {
      insights.push({
        title: isAr
          ? `تنبيه الهالك والفرز الثاني: نسبة العوادم ${cleanScrapRate}% (${fmtNum(totalScrap, 0)} وحدة/كجم)`
          : `Scrap & Waste Alert: ${cleanScrapRate}% Defect Rate (${fmtNum(totalScrap, 0)} units)`,
        description: isAr
          ? `بلغ إجمالي الفاقد والعوادم ${fmtNum(totalScrap, 0)} من إجمالي التشغيل${
              scrapFinancialLoss > 0 ? `، وهو ما يمثل خسارة مباشرة في الخامات والتشغيل بقيمة ${fmtNum(scrapFinancialLoss, 0)}` : ''
            }. التوصية: مراجعة شدّ خيوط السداء واللحمة ومعايرة الحساسات في الماكينات ذات النسبة الأعلى للفرز الثاني.`
          : `Total scrap reached ${fmtNum(totalScrap, 0)}${
              scrapFinancialLoss > 0 ? ` (direct material & conversion loss of ${fmtNum(scrapFinancialLoss, 0)})` : ''
            }. Recommendation: Inspect warp/weft tension and calibrate high-defect looms.`,
        severity: Number(cleanScrapRate) > 4.0 ? 'danger' : 'warning',
      })
    }

    if (totalStdCost > 0 && costVariance > 0) {
      insights.push({
        title: isAr
          ? `انحراف تكلفة التصنيع: زيادة +${costVarPct}% عن التكلفة المعيارية`
          : `Manufacturing Cost Variance: +${costVarPct}% Above Standard`,
        description: isAr
          ? `سجلت التكلفة الفعلية للإنتاج ${fmtNum(totalActCost, 0)} مقابل تكلفة معيارية مخططة ${fmtNum(totalStdCost, 0)}، بفارق تجاوز قدره ${fmtNum(costVariance, 0)}. التوصية: تدقيق معدلات استهلاك الغزل لكل تشغيلة وتقليل الفاقد في مراحل التحضير والصباغة.`
          : `Actual manufacturing cost hit ${fmtNum(totalActCost, 0)} vs ${fmtNum(totalStdCost, 0)} standard cost (+${fmtNum(costVariance, 0)} variance). Recommendation: Audit yarn consumption per batch and reduce preparation waste.`,
        severity: 'danger',
      })
    }

    if (byMachine.size > 0) {
      const sortedMachines = Array.from(byMachine.entries()).sort((a, b) => b[1].produced - a[1].produced)
      const topM = sortedMachines[0]!
      const lowM = sortedMachines[sortedMachines.length - 1]!
      const topMShare = Math.round((topM[1].produced / Math.max(totalProduced, 1)) * 100)

      const worstScrapMachine = [...sortedMachines].sort((a, b) => {
        const rateB = b[1].scrap / Math.max(b[1].produced + b[1].scrap, 1)
        const rateA = a[1].scrap / Math.max(a[1].produced + a[1].scrap, 1)
        return rateB - rateA
      })[0]!
      const worstMachineRate = (
        (worstScrapMachine[1].scrap / Math.max(worstScrapMachine[1].produced + worstScrapMachine[1].scrap, 1)) *
        100
      ).toFixed(1)

      widgets.push({
        id: 'mfg-machine-trend',
        chartType: 'trend_line',
        title: isAr ? 'الإنتاج الفعلي مقابل المستهدف حسب الماكينة / النول' : 'Actual vs Target Output by Machine/Loom',
        subtitle: isAr ? 'مقارنة الإنتاج الفعلي (الخط الأزرق) بالكمية المستهدفة (الخط المتقطع)' : 'Actual production vs planned target per machine',
        points: sortedMachines.slice(0, 8).map(([label, st]) => ({
          label,
          actual: Math.round(st.produced),
          benchmark: Math.round(st.target),
        })),
        changePct: `${byMachine.size} ${isAr ? 'ماكينات' : 'machines'}`,
        isNegative: false,
      })

      widgets.push({
        id: 'mfg-machine-donut',
        chartType: 'donut_share',
        title: isAr ? 'حصة الإنتاج حسب الماكينة / الخط' : 'Production Share by Machine/Line',
        subtitle: isAr
          ? `تنتج (${topM[0]}) نسبة ${topMShare}% (${fmtNum(topM[1].produced, 0)}) من إجمالي الإنتاج`
          : `(${topM[0]}) generates ${topMShare}% (${fmtNum(topM[1].produced, 0)}) of total output`,
        primaryLabel: topM[0],
        primaryCount: Math.round(topM[1].produced),
        secondaryCount: Math.max(0, Math.round(totalProduced - topM[1].produced)),
        percentage: topMShare,
      })

      if (sortedMachines.length >= 2) {
        const diffPct = lowM[1].produced > 0 ? Math.round(((topM[1].produced - lowM[1].produced) / lowM[1].produced) * 100) : 100
        widgets.push({
          id: 'mfg-machine-comp',
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة إنتاجية الماكينات: ${topM[0]} مقابل ${lowM[0]}`
            : `Machine Output Gap: ${topM[0]} vs ${lowM[0]}`,
          subtitle: isAr ? 'الفارق في كمية الإنتاج التام بين أعلى وأقل ماكينة' : 'Net output gap between top and bottom machine',
          items: [
            { label: topM[0], value: Math.round(topM[1].produced) },
            { label: lowM[0], value: Math.round(lowM[1].produced) },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })
      }

      insights.push({
        title: isAr
          ? `أداء الماكينات: (${worstScrapMachine[0]}) تسجل أعلى نسبة هالك (${worstMachineRate}%)`
          : `Machine Audit: (${worstScrapMachine[0]}) Highest Scrap Rate (${worstMachineRate}%)`,
        description: isAr
          ? `سجلت '${worstScrapMachine[0]}' أعلى معدل عوادم وفرز ثاني بنسبة ${worstMachineRate}% (${fmtNum(worstScrapMachine[1].scrap, 0)} وحدة/كجم)، بينما تتصدر '${topM[0]}' حجم الإنتاج الفعلي بواقع ${fmtNum(topM[1].produced, 0)}. التوصية: إيقاف وقائي لمعايرة '${worstScrapMachine[0]}' وفحص قطع الغيار المستهلكة.`
          : `'${worstScrapMachine[0]}' recorded the highest scrap rate at ${worstMachineRate}% (${fmtNum(worstScrapMachine[1].scrap, 0)} units), while '${topM[0]}' led output at ${fmtNum(topM[1].produced, 0)}. Recommendation: Schedule preventive calibration for '${worstScrapMachine[0]}'.`,
        severity: Number(worstMachineRate) > 5 ? 'danger' : 'warning',
      })
    }

    if (byShift.size > 0) {
      const sortedShifts = Array.from(byShift.entries()).sort((a, b) => b[1].produced - a[1].produced)
      const topShift = sortedShifts[0]!
      const lowShift = sortedShifts[sortedShifts.length - 1]!

      const worstScrapShift = [...sortedShifts].sort((a, b) => {
        const rateB = b[1].scrap / Math.max(b[1].produced + b[1].scrap, 1)
        const rateA = a[1].scrap / Math.max(a[1].produced + a[1].scrap, 1)
        return rateB - rateA
      })[0]!
      const worstShiftRate = (
        (worstScrapShift[1].scrap / Math.max(worstScrapShift[1].produced + worstScrapShift[1].scrap, 1)) *
        100
      ).toFixed(1)

      if (sortedShifts.length >= 2) {
        const diffPct = lowShift[1].produced > 0 ? Math.round(((topShift[1].produced - lowShift[1].produced) / lowShift[1].produced) * 100) : 100
        widgets.push({
          id: 'mfg-shift-comp',
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة أداء الورديات: ${topShift[0]} مقابل ${lowShift[0]}`
            : `Shift Performance: ${topShift[0]} vs ${lowShift[0]}`,
          subtitle: isAr ? 'مقارنة كمية الإنتاج التام بين الوردية الأعلى والوردية الأقل' : 'Net output comparison across production shifts',
          items: [
            { label: topShift[0], value: Math.round(topShift[1].produced) },
            { label: lowShift[0], value: Math.round(lowShift[1].produced) },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })

        insights.push({
          title: isAr
            ? `تحليل الورديات: ارتفاع الهالك في (${worstScrapShift[0]}) بنسبة ${worstShiftRate}%`
            : `Shift Analysis: Elevated Scrap in (${worstScrapShift[0]}) at ${worstShiftRate}%`,
          description: isAr
            ? `تتفوق '${topShift[0]}' في حجم الإنتاج بإجمالي ${fmtNum(topShift[1].produced, 0)}، بينما سجلت '${worstScrapShift[0]}' أعلى نسبة هالك وفرز ثاني بواقع ${worstShiftRate}%. التوصية: تعزيز الإشراف الفني وضبط جودة الاستلام والتسليم بين الورديات.`
            : `'${topShift[0]}' led output at ${fmtNum(topShift[1].produced, 0)}, whereas '${worstScrapShift[0]}' had the highest scrap rate (${worstShiftRate}%). Recommendation: Strengthen shift handover QA inspections.`,
          severity: 'warning',
        })
      }
    }

    if (byFabric.size > 0) {
      const sortedFabrics = Array.from(byFabric.entries()).sort((a, b) => b[1].produced - a[1].produced)
      const topF = sortedFabrics[0]!
      const topFShare = Math.round((topF[1].produced / Math.max(totalProduced, 1)) * 100)

      widgets.push({
        id: 'mfg-fabric-donut',
        chartType: 'donut_share',
        title: isAr ? 'توزيع الإنتاج حسب الصنف / نمرة الغزل' : 'Output Share by Fabric / Yarn Type',
        subtitle: isAr
          ? `يمثل صنف (${topF[0]}) نسبة ${topFShare}% (${fmtNum(topF[1].produced, 0)}) من الإنتاج`
          : `(${topF[0]}) accounts for ${topFShare}% (${fmtNum(topF[1].produced, 0)}) of output`,
        primaryLabel: topF[0],
        primaryCount: Math.round(topF[1].produced),
        secondaryCount: Math.max(0, Math.round(totalProduced - topF[1].produced)),
        percentage: topFShare,
      })
    }

    const mfgSummaryBars: Array<{ label: string; value: number; pct: number; isNegative: boolean }> = [
      { label: isAr ? 'الإنتاج التام (فرز أول)' : 'Net First-Grade Output', value: Math.round(totalProduced), pct: 100, isNegative: false },
    ]
    if (totalTarget > 0) {
      mfgSummaryBars.push({
        label: isAr ? 'الإنتاج المستهدف المخطط' : 'Planned Target Output',
        value: Math.round(totalTarget),
        pct: Math.min(100, Math.round((totalTarget / Math.max(totalProduced, totalTarget, 1)) * 100)),
        isNegative: false,
      })
    }
    if (totalScrap > 0) {
      mfgSummaryBars.push({
        label: isAr ? 'إجمالي الهالك والفرز الثاني' : 'Total Scrap & B-Grade',
        value: Math.round(totalScrap),
        pct: Math.min(100, Math.max(10, Math.round((totalScrap / Math.max(totalProduced, 1)) * 100))),
        isNegative: true,
      })
    }

    widgets.push({
      id: 'mfg-summary-bars',
      chartType: 'metric_distribution',
      title: isAr ? 'ملخص كفاءة الإنتاج والهالك بالمصنع' : 'Factory Production & Scrap Summary',
      subtitle: isAr ? 'مقارنة الإنتاج التام بالمستهدف وحجم العوادم' : 'Comparison of first-grade output, target, and scrap volume',
      metrics: mfgSummaryBars,
    })

    // مخططات ذكية إضافية لحالة الماكينات والطاقة والعيوب (مثل textile_engineering_dataset.csv)
    const speedCol = findColumn(columnNames, [/machine_speed|speed_rpm|rpm|سرعة/i])
    const tempCol = findColumn(columnNames, [/temperature|temp_c|حرارة/i])
    const energyCol = findColumn(columnNames, [/energy_usage|energy|kwh|طاقة/i])
    const maintCol = columnNames.find((c) => {
      const norm = normalizeColName(c)
      if (/hours|since|last|time|ساعات|منذ/i.test(norm)) return false
      return /maintenance_required|need_maintenance|صيانة_مطلوبة|تحتاج_صيانة|^maintenance$/i.test(norm)
    })
    const alertCol = findColumn(columnNames, [/alert_triggered|alert|تنبيه/i])

    if (maintCol || alertCol) {
      let maintCount = 0
      let alertCount = 0
      for (const r of rows) {
        if (maintCol && toNum(r[maintCol]) >= 1) maintCount++
        if (alertCol && toNum(r[alertCol]) >= 1) alertCount++
      }
      widgets.push({
        id: 'mfg-health-donut',
        chartType: 'donut_share',
        title: isAr ? 'حالة صيانة الماكينات والتشغيل' : 'Machine Maintenance Health',
        subtitle: isAr
          ? `${maintCount} سجل يحتاج صيانة و${alertCount} تنبيه نشط من أصل ${rowCount}`
          : `${maintCount} maintenance flags & ${alertCount} alerts out of ${rowCount}`,
        primaryLabel: isAr ? 'تحتاج صيانة' : 'Maintenance Req.',
        primaryCount: maintCount,
        secondaryCount: Math.max(0, rowCount - maintCount),
        percentage: Math.round((maintCount / Math.max(rowCount, 1)) * 100),
      })

      if (maintCount > 0 || alertCount > 0) {
        insights.push({
          title: isAr
            ? `تنبيه الصيانة والتشغيل: ${maintCount.toLocaleString('en-US')} سجل يتطلب صيانة`
            : `Maintenance Alert: ${maintCount.toLocaleString('en-US')} Records Require Service`,
          description: isAr
            ? `تم رصد ${maintCount.toLocaleString('en-US')} تشغيلة بحاجة لصيانة وقائية أو تصحيحية و${alertCount.toLocaleString('en-US')} تنبيه نشط من أصل ${rowCount.toLocaleString('en-US')} سجل. التوصية: جدولة الصيانة الدورية للأنوال الأعلى إجهاداً ومراجعة أسباب التنبيهات لتقليل التوقفات المفاجئة.`
            : `Detected ${maintCount.toLocaleString('en-US')} runs needing maintenance and ${alertCount.toLocaleString('en-US')} active alerts out of ${rowCount.toLocaleString('en-US')} records. Recommendation: Prioritize preventive maintenance on high-stress looms and audit alert triggers to minimize unplanned downtime.`,
          severity: alertCount > 50 ? 'danger' : 'warning',
        })
      }
    }

    if (speedCol || tempCol || energyCol) {
      const topRows = rows.slice(0, 10)
      widgets.push({
        id: 'mfg-ops-trend',
        chartType: 'trend_line',
        title: isAr ? 'مؤشر الإنتاج مقابل العيوب (أول 10 سجلات)' : 'Production vs Defects (First 10 Runs)',
        subtitle: isAr ? 'تتبع الأداء التشغيلي عبر الدفعات المسجلة' : 'Operational performance across recorded batches',
        points: topRows.map((r, i) => ({
          label: `#${i + 1}`,
          actual: Math.round(toNum(r[prodQtyCol])),
          benchmark: Math.round(scrapCol ? toNum(r[scrapCol]) * 10 : 0),
        })),
        changePct: Number(cleanScrapRate) > 4.0 ? (isAr ? 'مرتفع العيوب' : 'High Defects') : (isAr ? 'مستقر' : 'Stable'),
        isNegative: Number(cleanScrapRate) > 4.0,
      })
    }

    if (maintCol || alertCol) {
      let maintCount = 0
      let alertCount = 0
      for (const r of rows) {
        if (maintCol && toNum(r[maintCol]) >= 1) maintCount++
        if (alertCol && toNum(r[alertCol]) >= 1) alertCount++
      }
      widgets.push({
        id: 'mfg-alerts-comp',
        chartType: 'comparison_bar',
        title: isAr ? 'حالات الصيانة مقابل التنبيهات النشطة' : 'Maintenance Flags vs Active Alerts',
        subtitle: isAr ? 'مقارنة السجلات التي تتطلب صيانة بالسجلات التي أطلقت تنبيهاً' : 'Records requiring maintenance vs triggered alerts',
        items: [
          { label: isAr ? 'تحتاج صيانة' : 'Maintenance', value: maintCount },
          { label: isAr ? 'تنبيهات نشطة' : 'Alerts', value: alertCount },
        ],
        changePct: `${Math.round((alertCount / Math.max(rowCount, 1)) * 100)}%`,
        isNegative: alertCount > 0,
      })
    }

    const topMachineEntry = Array.from(byMachine.entries()).sort((a, b) => b[1].produced - a[1].produced)[0]
    const lowMachineEntry = Array.from(byMachine.entries()).sort((a, b) => a[1].produced - b[1].produced)[0]
    const topShiftEntry = Array.from(byShift.entries()).sort((a, b) => b[1].produced - a[1].produced)[0]
    const lowShiftEntry = Array.from(byShift.entries()).sort((a, b) => a[1].produced - b[1].produced)[0]

    const mfgCards: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = [
      {
        title: isAr
          ? 'قراءة لوحة التحكم (1/4) — الموقف الإنتاجي العام'
          : 'Dashboard Readout (1/4) — Overall Production Status',
        description: isAr
          ? `بلغ إجمالي الإنتاج التام (الفرز الأول) ${fmtNum(totalProduced, 0)} بنسبة تحقيق للمستهدف قدرها ${efficiencyPct}% عبر ${fmtNum(rowCount)} أمر تشغيل.`
          : `Total first-grade output reached ${fmtNum(totalProduced, 0)} (${efficiencyPct}% of planned target) across ${fmtNum(rowCount)} production runs.`,
        severity: Number(efficiencyPct) >= 85 ? 'positive' : 'warning',
      },
      {
        title: isAr
          ? 'قراءة لوحة التحكم (2/4) — مؤشر الهالك والفرز الثاني'
          : 'Dashboard Readout (2/4) — Scrap & B-Grade Indicator',
        description: isAr
          ? `سجل المصنع إجمالي هالك وعوادم بمقدار ${fmtNum(totalScrap, 0)} بنسبة ${cleanScrapRate}% من إجمالي التشغيل${
              scrapFinancialLoss > 0 ? ` (بتكلفة فاقد تقديرية ${fmtNum(scrapFinancialLoss, 0)})` : ''
            }.`
          : `Total factory scrap recorded ${fmtNum(totalScrap, 0)} (${cleanScrapRate}% of total production)${
              scrapFinancialLoss > 0 ? ` representing an estimated loss of ${fmtNum(scrapFinancialLoss, 0)}` : ''
            }.`,
        severity: Number(cleanScrapRate) > 4.0 ? 'danger' : 'positive',
      },
    ]

    if (topMachineEntry && lowMachineEntry) {
      mfgCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (3/4) — مقارنة أداء الماكينات / الأنوال'
          : 'Dashboard Readout (3/4) — Machine / Loom Performance',
        description: isAr
          ? `تتصدر '${topMachineEntry[0]}' إنتاجية المصنع بواقع ${fmtNum(topMachineEntry[1].produced, 0)}، تليها باقي الماكينات وصولاً إلى '${lowMachineEntry[0]}' بإنتاج ${fmtNum(lowMachineEntry[1].produced, 0)}.`
          : `'${topMachineEntry[0]}' leads factory output at ${fmtNum(topMachineEntry[1].produced, 0)}, down to '${lowMachineEntry[0]}' at ${fmtNum(lowMachineEntry[1].produced, 0)}.`,
        severity: 'positive',
      })
    }

    if (topShiftEntry && lowShiftEntry) {
      mfgCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (4/4) — مقارنة إنتاجية الورديات'
          : 'Dashboard Readout (4/4) — Shift Productivity Comparison',
        description: isAr
          ? `حققت '${topShiftEntry[0]}' أعلى إنتاجية بإجمالي ${fmtNum(topShiftEntry[1].produced, 0)}، مقارنة بـ ${fmtNum(lowShiftEntry[1].produced, 0)} في '${lowShiftEntry[0]}'.`
          : `'${topShiftEntry[0]}' achieved the highest output at ${fmtNum(topShiftEntry[1].produced, 0)}, compared to ${fmtNum(lowShiftEntry[1].produced, 0)} in '${lowShiftEntry[0]}'.`,
        severity: 'positive',
      })
    }

    insights.unshift(...mfgCards)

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
  // 2. وضع المهندس المدني وإدارة الموقع (Site Civil Engineering & Quantity Surveying)
  // =========================================================================
  const boqQtyCol = findColumn(columnNames, [
    /boq_qty|contract_qty|design_qty|planned_qty|estimated_qty|total_qty|كمية_المقايسة|الكمية_التعاقدية|الكمية_المخططة|كمية_الحصر|الكمية_المقدرة|الكمية_الكلية/i,
  ])
  const execQtyCol = findColumn(columnNames, [
    /executed_qty|actual_qty|completed_qty|work_done_qty|measured_qty|الكمية_المنفذة|الكمية_الفعلية|المنفذ_الفعلي|كمية_التنفيذ|حصر_المنفذ/i,
  ])
  const issuedMatCol = findColumn(columnNames, [
    /issued_qty|consumed_qty|material_issued|store_out|site_consumption|الكمية_المنصرفة|المنصرف_من_المخزن|المستهلك_الفعلي|كمية_الخامات_المنصرفة|منصرف_الموقع/i,
  ])
  const crewCol = findColumn(columnNames, [
    /crew|workers|manpower|labor_count|equipment_hours|العمالة|عدد_العمال|العمالة_الفنية|الأطقم|الطاقم|ساعات_المعدات/i,
  ])
  const activityCol = findColumn(columnNames, [
    /activity|wbs|boq_item|item_name|work_item|task|discipline|البند|وصف_البند|النشاط|المرحلة|الأعمال|نوع_الأعمال|بند_الأعمال/i,
  ])
  const zoneCol = findColumn(columnNames, [
    /zone|building|block|floor|sector|site|location|المنطقة|المبنى|العمارة|الدور|القطاع|الموقع|الزون/i,
  ])

  const hasBudgetAndActual = Boolean(
    findColumn(columnNames, [
      /^budget$|planned_cost|plannedcost|contract_value|boq_value|estimated_cost|baseline_cost|ميزانية|الميزانية|التكلفة_المخططة|التكلفة_التقديرية|قيمة_المقايسة|المقايسة|قيمة_العقد|إجمالي_المقايسة|اجمالي_المقايسة/i,
    ]) &&
      findColumn(columnNames, [
        /^actualcost$|actual_cost|spent_cost|executed_cost|incurred_cost|certified_value|التكلفة_الفعلية|تكلفة_فعلية|المنصرف_الفعلي|المصروفات_الفعلية|قيمة_الأعمال_المنفذة|الأعمال_المنفذة|المستخلصات_الفعلية|التكاليف_الفعلية/i,
      ])
  )

  if (boqQtyCol && execQtyCol && !hasBudgetAndActual) {
    let totalBoqQty = 0
    let totalExecQty = 0
    let totalIssuedMat = 0
    let totalCrew = 0
    let delayedItemsCount = 0
    let highWasteItemsCount = 0

    const byActivity = new Map<string, { count: number; boq: number; exec: number; issued: number; crew: number }>()
    const byZone = new Map<string, { count: number; boq: number; exec: number; issued: number }>()

    for (const r of rows) {
      const bQty = toNum(r[boqQtyCol])
      const eQty = toNum(r[execQtyCol])
      const iMat = issuedMatCol ? toNum(r[issuedMatCol]) : eQty
      const crw = crewCol ? toNum(r[crewCol]) : 0

      totalBoqQty += bQty
      totalExecQty += eQty
      totalIssuedMat += iMat
      totalCrew += crw

      const pctDone = bQty > 0 ? (eQty / bQty) * 100 : 100
      if (pctDone < 75) delayedItemsCount++
      if (issuedMatCol && eQty > 0 && (iMat - eQty) / eQty > 0.05) highWasteItemsCount++

      if (activityCol && r[activityCol] !== null && String(r[activityCol]).trim() !== '') {
        const key = String(r[activityCol]).trim()
        const curr = byActivity.get(key) || { count: 0, boq: 0, exec: 0, issued: 0, crew: 0 }
        curr.count++
        curr.boq += bQty
        curr.exec += eQty
        curr.issued += iMat
        curr.crew += crw
        byActivity.set(key, curr)
      }

      if (zoneCol && r[zoneCol] !== null && String(r[zoneCol]).trim() !== '') {
        const key = String(r[zoneCol]).trim()
        const curr = byZone.get(key) || { count: 0, boq: 0, exec: 0, issued: 0 }
        curr.count++
        curr.boq += bQty
        curr.exec += eQty
        curr.issued += iMat
        byZone.set(key, curr)
      }
    }

    const physicalProgressPct = totalBoqQty > 0 ? ((totalExecQty / totalBoqQty) * 100).toFixed(1) : '0.0'
    const remainingQty = Math.max(0, totalBoqQty - totalExecQty)
    const wastageQty = issuedMatCol ? totalIssuedMat - totalExecQty : 0
    const wastagePct = issuedMatCol && totalExecQty > 0 ? ((wastageQty / totalExecQty) * 100).toFixed(1) : '0.0'
    const avgProductivity = totalCrew > 0 ? (totalExecQty / totalCrew).toFixed(2) : '0'

    const kpis: SmartKpi[] = [
      {
        title: isAr ? 'نسبة الإنجاز الفعلي للكميات (BOQ)' : 'Physical BOQ Completion',
        value: `${physicalProgressPct}%`,
        change: `${fmtNum(totalExecQty, 0)} / ${fmtNum(totalBoqQty, 0)}`,
        isNegative: Number(physicalProgressPct) < 75,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'layers',
      },
      {
        title: isAr ? 'الكميات المتبقية للتنفيذ بالموقع' : 'Remaining Site Quantities',
        value: fmtNum(remainingQty, 0),
        change: `${delayedItemsCount} ${isAr ? 'بند دون 75% إنجاز' : 'items < 75% done'}`,
        isNegative: delayedItemsCount > Math.ceil(rowCount * 0.3),
        sparkline: 'M2 24 L22 18 L44 12 L62 10 L78 4',
        icon: 'target',
      },
    ]

    if (issuedMatCol) {
      kpis.push({
        title: isAr ? 'نسبة هالك الخامات بالموقع' : 'Site Material Wastage Rate',
        value: `${Number(wastagePct) > 0 ? '+' : ''}${wastagePct}%`,
        change:
          wastageQty > 0
            ? `${fmtNum(wastageQty, 0)} ${isAr ? 'زيادة عن الحصر' : 'over BOQ'}`
            : isAr
              ? 'ضمن المعدل الهندسي'
              : 'Within tolerance',
        isNegative: Number(wastagePct) > 5.0,
        sparkline: 'M2 8 L20 14 L40 18 L60 22 L78 27',
        icon: 'trend',
      })
    }

    if (totalCrew > 0) {
      kpis.push({
        title: isAr ? 'معدل إنتاجية العمالة / المعدات' : 'Crew / Equipment Productivity',
        value: `${avgProductivity}`,
        change: `${isAr ? 'وحدة/عامل عبر' : 'units/crew across'} ${fmtNum(totalCrew, 0)}`,
        isNegative: false,
        sparkline: 'M2 20 L25 18 L45 12 L65 8 L78 4',
        icon: 'award',
      })
    }

    if (kpis.length < 4) {
      const completenessVal = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
      kpis.push({
        title: isAr ? 'دقة بيانات الحصر اليومي' : 'Site Log Completeness',
        value: `${completenessVal}%`,
        change: `${fmtNum(rowCount)} ${isAr ? 'بند أعمال' : 'work items'}`,
        isNegative: Number(completenessVal) < 85,
        sparkline: 'M2 22 L22 17 L42 15 L60 9 L78 4',
        icon: 'award',
      })
    }

    const widgets: SmartChartWidget[] = []
    const insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = []

    const completenessPct = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
    insights.push({
      title: isAr ? `اكتمال سجلات الموقع والحصر بنسبة ${completenessPct}%` : `Site Engineering Log Completeness: ${completenessPct}%`,
      description: isAr
        ? `تم تحليل (${fmtNum(rowCount)}) بند أعمال هندسية بالموقع بإجمالي كميات منفذة ${fmtNum(totalExecQty, 0)} من أصل ${fmtNum(totalBoqQty, 0)} (${physicalProgressPct}%).`
        : `Analyzed (${fmtNum(rowCount)}) site work items with ${fmtNum(totalExecQty, 0)} executed out of ${fmtNum(totalBoqQty, 0)} (${physicalProgressPct}%).`,
      severity: 'positive',
    })

    if (issuedMatCol && Number(wastagePct) > 4.0) {
      insights.push({
        title: isAr
          ? `تنبيه هالك الموقع (Site Wastage): زيادة +${wastagePct}% في الخامات المنصرفة عن الحصر`
          : `Site Material Wastage Alert: +${wastagePct}% Over Theoretical BOQ`,
        description: isAr
          ? `تم صرف ${fmtNum(totalIssuedMat, 0)} من مخزن الموقع مقابل ${fmtNum(totalExecQty, 0)} كمية منفذة فعلياً (فارق هالك ${fmtNum(wastageQty, 0)} في ${highWasteItemsCount} بند). التوصية: مراجعة جداول تقطيع الحديد (BBS) وضبط تخزين والتشوين ومطابقة أذون الصرف اليومية.`
          : `Issued ${fmtNum(totalIssuedMat, 0)} from site store vs ${fmtNum(totalExecQty, 0)} executed (${fmtNum(wastageQty, 0)} variance across ${highWasteItemsCount} items). Recommendation: Audit Bar Bending Schedules (BBS), storage handling, and daily store requisitions.`,
        severity: Number(wastagePct) > 7.0 ? 'danger' : 'warning',
      })
    }

    if (byActivity.size > 0) {
      const sortedAct = Array.from(byActivity.entries()).sort((a, b) => b[1].exec - a[1].exec)
      const topA = sortedAct[0]!
      const topAShare = Math.round((topA[1].exec / Math.max(totalExecQty, 1)) * 100)

      const laggingAct = [...sortedAct].sort((a, b) => {
        const pctA = a[1].boq > 0 ? a[1].exec / a[1].boq : 1
        const pctB = b[1].boq > 0 ? b[1].exec / b[1].boq : 1
        return pctA - pctB
      })[0]!
      const laggingPct = laggingAct[1].boq > 0 ? ((laggingAct[1].exec / laggingAct[1].boq) * 100).toFixed(1) : '100.0'

      widgets.push({
        id: 'site-activity-trend',
        chartType: 'trend_line',
        title: isAr ? 'الكميات المنفذة مقابل كميات المقايسة حسب البند' : 'Executed vs BOQ Quantities by Activity',
        subtitle: isAr ? 'مقارنة الكمية المنفذة فعلياً (الخط الأزرق) بكمية المقايسة (الخط المتقطع)' : 'Actual executed vs design BOQ quantity per item',
        points: sortedAct.slice(0, 8).map(([label, st]) => ({
          label,
          actual: Math.round(st.exec),
          benchmark: Math.round(st.boq),
        })),
        changePct: `${physicalProgressPct}%`,
        isNegative: Number(physicalProgressPct) < 75,
      })

      widgets.push({
        id: 'site-activity-donut',
        chartType: 'donut_share',
        title: isAr ? 'توزيع حجم التنفيذ حسب بنود الأعمال' : 'Execution Share by Work Activity',
        subtitle: isAr
          ? `يمثل بند (${topA[0]}) نسبة ${topAShare}% (${fmtNum(topA[1].exec, 0)}) من إجمالي الكميات المنفذة`
          : `(${topA[0]}) accounts for ${topAShare}% (${fmtNum(topA[1].exec, 0)}) of executed volume`,
        primaryLabel: topA[0],
        primaryCount: Math.round(topA[1].exec),
        secondaryCount: Math.max(0, Math.round(totalExecQty - topA[1].exec)),
        percentage: topAShare,
      })

      if (Number(laggingPct) < 85) {
        insights.push({
          title: isAr
            ? `أولوية التنفيذ بالموقع: بند (${laggingAct[0]}) متأخر بنسبة إنجاز ${laggingPct}% فقط`
            : `Site Priority: (${laggingAct[0]}) Lagging at ${laggingPct}% Completion`,
          description: isAr
            ? `سجل بند '${laggingAct[0]}' تنفيذ ${fmtNum(laggingAct[1].exec, 0)} من أصل ${fmtNum(laggingAct[1].boq, 0)} (متبقي ${fmtNum(Math.max(0, laggingAct[1].boq - laggingAct[1].exec), 0)}). التوصية: توجيه أطقم العمالة والمعدات الإضافية لبند '${laggingAct[0]}' لتجنب تعطيل البنود اللاحقة على المسار الحرج.`
            : `'${laggingAct[0]}' completed ${fmtNum(laggingAct[1].exec, 0)} of ${fmtNum(laggingAct[1].boq, 0)}. Recommendation: Reallocate site crews and equipment to '${laggingAct[0]}' to protect successor activities.`,
          severity: Number(laggingPct) < 50 ? 'danger' : 'warning',
        })
      }
    }

    if (byZone.size > 0) {
      const sortedZones = Array.from(byZone.entries()).sort((a, b) => b[1].exec - a[1].exec)
      const topZ = sortedZones[0]!
      const lowZ = sortedZones[sortedZones.length - 1]!
      const topZShare = Math.round((topZ[1].exec / Math.max(totalExecQty, 1)) * 100)

      widgets.push({
        id: 'site-zone-donut',
        chartType: 'donut_share',
        title: isAr ? 'توزيع الإنجاز حسب المباني / قطاعات الموقع' : 'Progress Share by Building / Site Zone',
        subtitle: isAr
          ? `يتصدر قطاع (${topZ[0]}) بنسبة ${topZShare}% (${fmtNum(topZ[1].exec, 0)}) من الإنجاز`
          : `(${topZ[0]}) leads with ${topZShare}% (${fmtNum(topZ[1].exec, 0)}) of execution`,
        primaryLabel: topZ[0],
        primaryCount: Math.round(topZ[1].exec),
        secondaryCount: Math.max(0, Math.round(totalExecQty - topZ[1].exec)),
        percentage: topZShare,
      })

      if (sortedZones.length >= 2) {
        const diffPct = lowZ[1].exec > 0 ? Math.round(((topZ[1].exec - lowZ[1].exec) / lowZ[1].exec) * 100) : 100
        widgets.push({
          id: 'site-zone-comp',
          chartType: 'comparison_bar',
          title: isAr
            ? `مقارنة إنجاز القطاعات: ${topZ[0]} مقابل ${lowZ[0]}`
            : `Zone Progress: ${topZ[0]} vs ${lowZ[0]}`,
          subtitle: isAr ? 'الفارق في الكميات المنفذة بين أسرع وأبطأ قطاع بالموقع' : 'Executed quantity gap between fastest and slowest site zone',
          items: [
            { label: topZ[0], value: Math.round(topZ[1].exec) },
            { label: lowZ[0], value: Math.round(lowZ[1].exec) },
          ],
          changePct: `+${diffPct}%`,
          isNegative: false,
        })
      }
    }

    const siteSummaryBars: Array<{ label: string; value: number; pct: number; isNegative: boolean }> = [
      {
        label: isAr ? 'إجمالي كميات المقايسة (BOQ)' : 'Total BOQ Quantity',
        value: Math.round(totalBoqQty),
        pct: 100,
        isNegative: false,
      },
      {
        label: isAr ? 'الكميات المنفذة فعلياً بالموقع' : 'Executed Site Quantity',
        value: Math.round(totalExecQty),
        pct: Math.min(100, Math.round((totalExecQty / Math.max(totalBoqQty, 1)) * 100)),
        isNegative: Number(physicalProgressPct) < 75,
      },
      {
        label: isAr ? 'الكميات المتبقية للتنفيذ' : 'Remaining Quantity',
        value: Math.round(remainingQty),
        pct: Math.min(100, Math.round((remainingQty / Math.max(totalBoqQty, 1)) * 100)),
        isNegative: false,
      },
    ]

    widgets.push({
      id: 'site-summary-bars',
      chartType: 'metric_distribution',
      title: isAr ? 'ملخص الموقف التنفيذي للكميات بالموقع' : 'Site Quantity Execution Summary',
      subtitle: isAr ? 'مقارنة كمية المقايسة بالمنفذ الفعلي والمتبقي' : 'Comparison of BOQ, executed, and remaining quantities',
      metrics: siteSummaryBars,
    })

    const siteCards: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = [
      {
        title: isAr
          ? 'قراءة المهندس المدني (1/3) — الموقف التنفيذي للحصر'
          : 'Site Engineer Readout (1/3) — Physical Progress Status',
        description: isAr
          ? `بلغت نسبة الإنجاز الفعلي للكميات ${physicalProgressPct}% (${fmtNum(totalExecQty, 0)} منفذ من إجمالي ${fmtNum(totalBoqQty, 0)})، ويتبقى ${fmtNum(remainingQty, 0)} لاستكمال المقايسة.`
          : `Physical completion reached ${physicalProgressPct}% (${fmtNum(totalExecQty, 0)} executed of ${fmtNum(totalBoqQty, 0)}), with ${fmtNum(remainingQty, 0)} remaining.`,
        severity: Number(physicalProgressPct) >= 75 ? 'positive' : 'warning',
      },
      {
        title: isAr
          ? 'قراءة المهندس المدني (2/3) — رقابة الخامات والهالك بالموقع'
          : 'Site Engineer Readout (2/3) — Material & Wastage Control',
        description: issuedMatCol
          ? isAr
            ? `سجلت الخامات المنصرفة من المخزن انحراف هالك بنسبة ${wastagePct}% (${fmtNum(wastageQty, 0)}) مقارنة بالحصر الهندسي الفعلي.`
            : `Site store material issuance recorded a ${wastagePct}% wastage variance (${fmtNum(wastageQty, 0)}) vs theoretical BOQ.`
          : isAr
            ? `تم حصر ${fmtNum(rowCount)} بند أعمال بالموقع؛ يمكنك إضافة عمود (الكمية_المنصرفة) لقياس هالك الحديد والخرسانة تلقائياً.`
            : `Tracked ${fmtNum(rowCount)} site work items; include an (Issued_Qty) column to automatically monitor material wastage.`,
        severity: Number(wastagePct) > 5.0 ? 'danger' : 'positive',
      },
    ]

    if (totalCrew > 0) {
      siteCards.push({
        title: isAr
          ? 'قراءة المهندس المدني (3/3) — إنتاجية أطقم العمل والمعدات'
          : 'Site Engineer Readout (3/3) — Crew & Equipment Productivity',
        description: isAr
          ? `بلغ متوسط الإنتاجية ${avgProductivity} وحدة تنفيذية لكل فرد/معدة عبر إجمالي ${fmtNum(totalCrew, 0)} طاقم مسجل بالموقع.`
          : `Average site productivity reached ${avgProductivity} units per worker/equipment across ${fmtNum(totalCrew, 0)} recorded resources.`,
        severity: 'positive',
      })
    }

    insights.unshift(...siteCards)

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
  // 3. وضع الإدارة الهندسية ومكتب إدارة المشاريع (Engineering, PMO & Cost Control)
  // =========================================================================
  const budgetCol = findColumn(columnNames, [
    /^budget$|planned_cost|plannedcost|contract_value|boq_value|estimated_cost|baseline_cost|ميزانية|الميزانية|التكلفة_المخططة|التكلفة_التقديرية|قيمة_المقايسة|المقايسة|قيمة_العقد|إجمالي_المقايسة|اجمالي_المقايسة/i,
  ])
  const actualCostCol = findColumn(columnNames, [
    /^actualcost$|actual_cost|spent_cost|executed_cost|incurred_cost|certified_value|التكلفة_الفعلية|تكلفة_فعلية|المنصرف_الفعلي|المصروفات_الفعلية|قيمة_الأعمال_المنفذة|الأعمال_المنفذة|المستخلصات_الفعلية|التكاليف_الفعلية/i,
  ])
  const plannedProgCol = findColumn(columnNames, [
    /planned_progress|planned_pct|scheduled_progress|baseline_progress|نسبة_الإنجاز_المخططة|نسبة_الانجاز_المخططة|الإنجاز_المخطط|الانجاز_المخطط|المخطط_التنفيذي/i,
  ])
  const actualProgCol = findColumn(columnNames, [
    /actual_progress|actual_pct|completion_pct|progress_pct|work_done_pct|نسبة_الإنجاز_الفعلية|نسبة_الانجاز_الفعلية|نسبة_الإنجاز|نسبة_الانجاز|الإنجاز_الفعلي|الانجاز_الفعلي|نسبة_التنفيذ/i,
  ])
  const voCol = findColumn(columnNames, [
    /variation_order|change_order|vo_amount|claims|أوامر_التغيير|اوامر_التغيير|أمر_تغيير|امر_تغيير|تعديلات_العقد|الأعمال_الإضافية|الاعمال_الاضافية/i,
  ])
  const retentionCol = findColumn(columnNames, [
    /retention|deductions|محجوز_ضمان|تأمين_ابتدائي|تأمين_نهائي|الاستقطاعات|استقطاعات/i,
  ])
  const plannedDurCol = findColumn(columnNames, [
    /plannedduration|planned_duration|contract_duration|المدة_المخططة|مدة_العقد|المدة_التعاقدية|المدة_المقدرة/i,
  ])
  const actualDurCol = findColumn(columnNames, [
    /actualduration|actual_duration|elapsed_duration|المدة_الفعلية|مدة_التنفيذ|المدة_المنقضية/i,
  ])
  const delayFlagCol = findColumn(columnNames, [/^delay$|is_delayed|تأخير|متأخر|حالة_التأخير/i])
  const overrunFlagCol = findColumn(columnNames, [/^costoverrun$|cost_overrun|تجاوز_الميزانية|انحراف_التكلفة/i])
  const contractorCol = findColumn(columnNames, [
    /contractor|subcontractor|vendor|مقاول|المقاول|مقاول_الباطن|الشركة_المنفذة|المورد/i,
  ])
  const projTypeCol = findColumn(columnNames, [
    /projecttype|project_type|discipline|work_package|boq_category|phase|stage|نوع_المشروع|التخصص|البند|بند_الأعمال|المرحلة|طبيعة_الأعمال|القطاع/i,
  ])
  const regionCol = findColumn(columnNames, [
    /region|city|location|site|project_name|project|منطقة|المنطقة|مدينة|الموقع|موقع_العمل|اسم_المشروع|المشروع/i,
  ])
  const permitsCol = findColumn(columnNames, [
    /permitsdelay|permits_delay|approval_delay|تأخر_التراخيص|تأخير_الاعتمادات|مدة_التراخيص/i,
  ])
  const safetyCol = findColumn(columnNames, [
    /safetyincidents|safety_incidents|hse_incidents|accidents|حوادث_السلامة|مخالفات_السلامة|حوادث_الموقع/i,
  ])

  if (budgetCol && actualCostCol) {
    let totalBudget = 0
    let totalActualCost = 0
    let totalEarnedValue = 0
    let totalPlannedValue = 0
    let totalVO = 0
    let totalRetention = 0
    let overrunProjectsCount = 0
    let delayedProjectsCount = 0
    let criticalRedFlagCount = 0
    let totalDelayDays = 0
    let totalPermitsDelay = 0
    let totalSafetyIncidents = 0
    let plannedProgSum = 0
    let actualProgSum = 0
    let progRowsCount = 0

    const byType = new Map<string, { count: number; budget: number; actual: number; ev: number; vo: number }>()
    const byContractor = new Map<string, { count: number; budget: number; actual: number; delayed: number; critical: number }>()
    const byRegion = new Map<string, { count: number; budget: number; actual: number; delayed: number }>()

    for (const r of rows) {
      const b = toNum(r[budgetCol])
      const ac = toNum(r[actualCostCol])
      const vo = voCol ? toNum(r[voCol]) : 0
      const ret = retentionCol ? toNum(r[retentionCol]) : 0

      totalBudget += b
      totalActualCost += ac
      totalVO += vo
      totalRetention += ret

      let pProg = plannedProgCol ? toNum(r[plannedProgCol]) : 0
      let aProg = actualProgCol ? toNum(r[actualProgCol]) : 0
      if (pProg > 0 && pProg <= 1 && actualProgCol && toNum(r[actualProgCol]) <= 1) {
        pProg = pProg * 100
        aProg = aProg * 100
      }

      if (plannedProgCol || actualProgCol) {
        const effectivePlanned = plannedProgCol ? pProg : 100
        const effectiveActual = actualProgCol ? aProg : 100
        plannedProgSum += effectivePlanned
        actualProgSum += effectiveActual
        progRowsCount++
        totalPlannedValue += b * (effectivePlanned / 100)
        totalEarnedValue += b * (effectiveActual / 100)
      }

      const isOverrun = overrunFlagCol
        ? toNum(r[overrunFlagCol]) === 1
        : actualProgCol && aProg > 0
          ? ac > b * (aProg / 100) * 1.03
          : ac > b
      if (isOverrun) overrunProjectsCount++

      const pDur = plannedDurCol ? toNum(r[plannedDurCol]) : 0
      const aDur = actualDurCol ? toNum(r[actualDurCol]) : 0
      const isDelayed = delayFlagCol
        ? toNum(r[delayFlagCol]) === 1
        : plannedProgCol && actualProgCol
          ? aProg + 2 < pProg
          : aDur > pDur
      if (isDelayed) delayedProjectsCount++
      if (aDur > pDur) totalDelayDays += aDur - pDur
      if (isOverrun && isDelayed) criticalRedFlagCount++

      if (permitsCol) totalPermitsDelay += toNum(r[permitsCol])
      if (safetyCol) totalSafetyIncidents += toNum(r[safetyCol])

      if (projTypeCol && r[projTypeCol] !== null && String(r[projTypeCol]).trim() !== '') {
        const key = String(r[projTypeCol]).trim()
        const curr = byType.get(key) || { count: 0, budget: 0, actual: 0, ev: 0, vo: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        curr.ev += actualProgCol ? b * (aProg / 100) : b
        curr.vo += vo
        byType.set(key, curr)
      }

      if (contractorCol && r[contractorCol] !== null && String(r[contractorCol]).trim() !== '') {
        const key = String(r[contractorCol]).trim()
        const curr = byContractor.get(key) || { count: 0, budget: 0, actual: 0, delayed: 0, critical: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        if (isDelayed) curr.delayed++
        if (isDelayed && isOverrun) curr.critical++
        byContractor.set(key, curr)
      }

      if (regionCol && r[regionCol] !== null && String(r[regionCol]).trim() !== '') {
        const key = String(r[regionCol]).trim()
        const curr = byRegion.get(key) || { count: 0, budget: 0, actual: 0, delayed: 0 }
        curr.count++
        curr.budget += b
        curr.actual += ac
        if (isDelayed) curr.delayed++
        byRegion.set(key, curr)
      }
    }

    const hasEvmProgress = progRowsCount > 0 && totalEarnedValue > 0
    const totalVariance = totalActualCost - totalBudget
    const variancePct = totalBudget > 0 ? ((totalVariance / totalBudget) * 100).toFixed(1) : '0.0'
    const delayRatePct = ((delayedProjectsCount / rowCount) * 100).toFixed(1)
    const overrunRatePct = ((overrunProjectsCount / rowCount) * 100).toFixed(1)

    const cpi = hasEvmProgress && totalActualCost > 0 ? totalEarnedValue / totalActualCost : totalActualCost > 0 ? totalBudget / totalActualCost : 1
    const spi =
      hasEvmProgress && totalPlannedValue > 0
        ? totalEarnedValue / totalPlannedValue
        : plannedProgSum > 0
          ? actualProgSum / plannedProgSum
          : 1
    const avgActualProg = progRowsCount > 0 ? (actualProgSum / progRowsCount).toFixed(1) : '100.0'
    const avgPlannedProg = progRowsCount > 0 ? (plannedProgSum / progRowsCount).toFixed(1) : '100.0'
    const voPctOfContract = totalBudget > 0 ? ((totalVO / totalBudget) * 100).toFixed(1) : '0.0'

    const kpis: SmartKpi[] = [
      {
        title: isAr ? 'قيمة المقايسات / الميزانية المعتمدة' : 'Approved BOQ / Contract Budget',
        value: fmtNum(totalBudget, 0),
        change:
          totalVO > 0
            ? `+${fmtNum(totalVO, 0)} ${isAr ? 'أوامر تغيير' : 'VO'} (${voPctOfContract}%)`
            : `${fmtNum(rowCount)} ${isAr ? 'بند / مشروع' : 'items / projects'}`,
        isNegative: Number(voPctOfContract) > 10,
        sparkline: 'M2 25 L20 20 L38 14 L56 16 L78 5',
        icon: 'layers',
      },
      {
        title: isAr ? 'إجمالي التكلفة الفعلية المنصرفة' : 'Total Actual Executed Cost',
        value: fmtNum(totalActualCost, 0),
        change: hasEvmProgress
          ? `CPI: ${cpi.toFixed(2)} (${cpi >= 1 ? (isAr ? 'كفاءة مالية' : 'On Budget') : (isAr ? 'تجاوز تكلفة' : 'Cost Overrun')})`
          : `${Number(variancePct) >= 0 ? '+' : ''}${variancePct}% ${isAr ? 'انحراف' : 'variance'}`,
        isNegative: hasEvmProgress ? cpi < 0.98 : totalVariance > 0,
        sparkline: 'M2 24 L22 18 L44 12 L62 10 L78 4',
        icon: 'trend',
      },
      {
        title: hasEvmProgress
          ? isAr
            ? 'نسبة الإنجاز الفعلي مقابل المخطط'
            : 'Actual vs. Planned Progress'
          : isAr
            ? 'صافي انحراف التكاليف'
            : 'Net Cost Variance',
        value: hasEvmProgress ? `${avgActualProg}%` : `${totalVariance > 0 ? '+' : ''}${fmtNum(totalVariance, 0)}`,
        change: hasEvmProgress
          ? `${isAr ? 'المخطط' : 'Planned'} ${avgPlannedProg}% • SPI: ${spi.toFixed(2)}`
          : `${overrunProjectsCount} ${isAr ? 'بند/مشروع متجاوز' : 'over-budget'} (${overrunRatePct}%)`,
        isNegative: hasEvmProgress ? spi < 0.95 : totalVariance > 0,
        sparkline: 'M2 8 L20 14 L40 18 L60 22 L78 27',
        icon: 'target',
      },
      {
        title: isAr ? 'معدل التأخر الزمني والحالات الحرجة' : 'Schedule Delay & Critical Rate',
        value: `${delayRatePct}%`,
        change:
          criticalRedFlagCount > 0
            ? `${criticalRedFlagCount} ${isAr ? 'حالة حرجة (تأخر + تكلفة)' : 'critical red-flag'}`
            : `${delayedProjectsCount} ${isAr ? 'متأخر زمنياً' : 'delayed'}`,
        isNegative: Number(delayRatePct) > 25 || criticalRedFlagCount > 0,
        sparkline: 'M2 20 L25 18 L45 12 L65 8 L78 4',
        icon: 'award',
      },
    ]

    const widgets: SmartChartWidget[] = []
    const insights: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = []

    const completenessPct = (((rowCount * columnCount - missingValuesCount) / (rowCount * columnCount)) * 100).toFixed(0)
    insights.push({
      title: isAr ? `اكتمال سجلات المتابعة الهندسية بنسبة ${completenessPct}%` : `Engineering Log Completeness: ${completenessPct}%`,
      description: isAr
        ? `تم تدقيق (${fmtNum(rowCount)}) سجل هندسي عبر (${columnCount}) مؤشر مالي وزمني لتقييم كفاءة التكلفة (CPI = ${cpi.toFixed(2)}) والالتزام بالجدول الزمني (SPI = ${spi.toFixed(2)}).`
        : `Audited (${fmtNum(rowCount)}) engineering records across (${columnCount}) cost and schedule indicators (CPI = ${cpi.toFixed(2)}, SPI = ${spi.toFixed(2)}).`,
      severity: 'positive',
    })

    if (hasEvmProgress && cpi < 0.98) {
      const evGap = totalActualCost - totalEarnedValue
      insights.push({
        title: isAr
          ? `تنبيه رقابة التكاليف (Cost Control): مؤشر CPI = ${cpi.toFixed(2)} (نزيف مالي بقيمة ${fmtNum(evGap, 0)})`
          : `Cost Control Alert: CPI = ${cpi.toFixed(2)} (${fmtNum(evGap, 0)} Cost Overrun vs Earned Value)`,
        description: isAr
          ? `بلغت التكلفة الفعلية المنصرفة ${fmtNum(totalActualCost, 0)} في حين أن القيمة المكتسبة للأعمال المنفذة فعلياً (${avgActualProg}%) تساوي ${fmtNum(totalEarnedValue, 0)} فقط. التوصية: مراجعة معدلات الهالك في الخامات (الحديد/الأسمنت/التشطيبات) ومطابقة مستخلصات مقاولي الباطن مع الحصر الفعلي على الطبيعة.`
          : `Actual cost reached ${fmtNum(totalActualCost, 0)} while Earned Value for ${avgActualProg}% completion is only ${fmtNum(totalEarnedValue, 0)}. Recommendation: Audit site material wastage and reconcile subcontractor invoices against physical BOQ measurements.`,
        severity: 'danger',
      })
    } else if (totalVariance > 0) {
      insights.push({
        title: isAr
          ? `تنبيه مالي: تجاوز الميزانية في ${overrunRatePct}% من البنود/المشاريع`
          : `Budget Risk: ${overrunRatePct}% of Items/Projects Over Budget`,
        description: isAr
          ? `بلغت التكلفة الفعلية ${fmtNum(totalActualCost, 0)} مقابل ميزانية مخططة ${fmtNum(totalBudget, 0)}، بفارق تجاوز قدره ${fmtNum(totalVariance, 0)} (+${variancePct}%). التوصية: تفعيل ضوابط أوامر التغيير ومراجعة عقود توريد المواد ذات التضخم المرتفع.`
          : `Actual cost reached ${fmtNum(totalActualCost, 0)} vs ${fmtNum(totalBudget, 0)} budget (+${variancePct}% overrun). Recommendation: Enforce strict change-order governance and lock supplier material rates.`,
        severity: 'danger',
      })
    }

    if (totalVO > 0 && Number(voPctOfContract) > 8) {
      insights.push({
        title: isAr
          ? `تضخم أوامر التغيير (Variation Orders): +${voPctOfContract}% من قيمة التعاقد`
          : `Variation Orders Alert: +${voPctOfContract}% of Contract Value`,
        description: isAr
          ? `سجلت أوامر التغيير والأعمال الإضافية قيمة إجمالية قدرها ${fmtNum(totalVO, 0)} (${voPctOfContract}% من المقايسة الأساسية). التوصية: حصر كافة أوامر التغيير غير المعتمدة رسمياً من الاستشاري/المالك لاعتمادها في المستخلص القادم وحماية السيولة النقدية.`
          : `Variation orders reached ${fmtNum(totalVO, 0)} (${voPctOfContract}% of baseline contract). Recommendation: Formalize consultant/client sign-offs for unapproved VOs before the next interim payment certificate.`,
        severity: 'warning',
      })
    }

    if (delayedProjectsCount > 0) {
      const avgDelay = Math.round(totalDelayDays / Math.max(delayedProjectsCount, 1))
      const avgPermits = Math.round(totalPermitsDelay / rowCount)
      insights.push({
        title: isAr
          ? `مخاطر الجدول الزمني (PMO): تأخر ${delayRatePct}% من الأعمال${criticalRedFlagCount > 0 ? ` (${criticalRedFlagCount} حالة حرجة)` : ''}`
          : `Schedule Risk (PMO): ${delayRatePct}% Delayed${criticalRedFlagCount > 0 ? ` (${criticalRedFlagCount} Critical)` : ''}`,
        description: isAr
          ? `تأخر تنفيذ ${fmtNum(delayedProjectsCount)} بند/مشروع عن البرنامج الزمني المخطط${
              avgDelay > 0 ? ` بمتوسط تأخير ${avgDelay} يوم` : ''
            }${avgPermits > 0 ? ` مع متوسط تأخير اعتمادات/تراخيص ${avgPermits} يوم` : ''}${
              totalSafetyIncidents > 0 ? ` وإجمالي ${fmtNum(totalSafetyIncidents)} ملاحظة سلامة مهنية` : ''
            }. التوصية: إعداد برنامج زمني مضغوط (Recovery Schedule) للأنشطة الواقعة على المسار الحرج (Critical Path).`
          : `${fmtNum(delayedProjectsCount)} items/projects missed planned schedules${
              avgDelay > 0 ? ` (avg ${avgDelay} days delay)` : ''
            }. Recommendation: Issue a Recovery Schedule focusing on Critical Path activities.`,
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
        title: isAr ? 'التكلفة الفعلية مقابل الميزانية حسب البند / نوع المشروع' : 'Actual Cost vs Planned Budget by Discipline / Type',
        subtitle: isAr ? 'مقارنة الإنفاق الفعلي (الخط الأزرق) بالمقايسة المعتمدة (الخط المتقطع)' : 'Actual expenditure vs approved BOQ budget per sector',
        points: sortedTypes.slice(0, 8).map(([label, st]) => ({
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
        title: isAr ? 'توزيع الأعمال حسب التخصص / نوع المشروع' : 'Work Distribution by Discipline / Project Type',
        subtitle: isAr
          ? `تمثل أعمال (${topType[0]}) نسبة ${topTypeShare}% (${topType[1].count} بند/مشروع)`
          : `(${topType[0]}) represents ${topTypeShare}% (${topType[1].count} items/projects)`,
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
          subtitle: isAr ? 'مقارنة إجمالي التكلفة الفعلية بين أعلى وأقل بند/قطاع إنشائي' : 'Actual cost comparison between highest and lowest sectors',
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
        title: isAr ? 'توزيع الأعمال على المقاولين / مقاولي الباطن' : 'Work Allocation by Contractor / Subcontractor',
        subtitle: isAr
          ? `ينفذ (${topC[0]}) نسبة ${topCShare}% (${topC[1].count} بند/مشروع)`
          : `(${topC[0]}) executes ${topCShare}% (${topC[1].count} items/projects)`,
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
          subtitle: isAr ? 'مقارنة إجمالي التكلفة الفعلية للأعمال المنفذة لكل مقاول' : 'Total actual project value per contractor',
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
            ? `سجل المقاول '${worstOverrunC[0]}' أعلى نسبة تجاوز عن الميزانية بواقع +${worstPct}% عبر ${worstOverrunC[1].count} بند/مشروع (منها ${worstOverrunC[1].delayed} متأخر)، بينما يتصدر '${topC[0]}' حجم الأعمال المنفذة بإجمالي ${fmtNum(topC[1].actual, 0)}. التوصية: ربط صرف المستخلصات للمقاول '${worstOverrunC[0]}' بتحقيق مستهدفات الجدول الزمني والتكلفة.`
            : `'${worstOverrunC[0]}' recorded a +${worstPct}% cost overrun across ${worstOverrunC[1].count} items (${worstOverrunC[1].delayed} delayed). Recommendation: Tie milestone payments to schedule and budget compliance.`,
          severity: 'warning',
        })
      }
    }

    const summaryMetrics: Array<{ label: string; value: number; pct: number; isNegative: boolean }> = [
      {
        label: isAr ? 'المقايسة / الميزانية المعتمدة' : 'Approved BOQ / Budget',
        value: Math.round(totalBudget),
        pct: Math.min(100, Math.round((totalBudget / Math.max(totalActualCost, totalBudget, 1)) * 100)),
        isNegative: false,
      },
      {
        label: isAr ? 'التكلفة الفعلية المنصرفة' : 'Total Actual Cost',
        value: Math.round(totalActualCost),
        pct: Math.min(100, Math.round((totalActualCost / Math.max(totalActualCost, totalBudget, 1)) * 100)),
        isNegative: false,
      },
    ]

    if (hasEvmProgress) {
      summaryMetrics.push({
        label: isAr ? 'القيمة المكتسبة للأعمال المنفذة (EV)' : 'Earned Value (EV)',
        value: Math.round(totalEarnedValue),
        pct: Math.min(100, Math.round((totalEarnedValue / Math.max(totalActualCost, totalBudget, 1)) * 100)),
        isNegative: totalEarnedValue < totalActualCost,
      })
    } else {
      summaryMetrics.push({
        label: isAr ? 'صافي انحراف التكاليف' : 'Net Cost Variance',
        value: Math.round(Math.abs(totalVariance)),
        pct: Math.min(100, Math.max(12, Math.round((Math.abs(totalVariance) / Math.max(totalActualCost, 1)) * 100))),
        isNegative: totalVariance > 0,
      })
    }

    if (totalVO > 0) {
      summaryMetrics.push({
        label: isAr ? 'إجمالي أوامر التغيير (VO)' : 'Total Variation Orders (VO)',
        value: Math.round(totalVO),
        pct: Math.min(100, Math.max(10, Math.round((totalVO / Math.max(totalBudget, 1)) * 100))),
        isNegative: Number(voPctOfContract) > 10,
      })
    }

    widgets.push({
      id: 'const-financial-summary',
      chartType: 'metric_distribution',
      title: isAr ? 'الملخص المالي والهندسي للإدارة العليا' : 'Executive Engineering & Financial Summary',
      subtitle: isAr ? 'مقارنة الميزانية المعتمدة والتكلفة الفعلية والقيمة المكتسبة' : 'Comparison of approved budget, actual cost, and earned value',
      metrics: summaryMetrics,
    })

    if (byRegion.size > 0) {
      const sortedReg = Array.from(byRegion.entries()).sort((a, b) => b[1].actual - a[1].actual)
      const topReg = sortedReg[0]!
      const lowReg = sortedReg[sortedReg.length - 1]!
      insights.push({
        title: isAr
          ? `التوزيع الجغرافي / المواقع: (${topReg[0]}) تستحوذ على أعلى إنفاق إنشائي`
          : `Site / Regional Footprint: (${topReg[0]}) Leads Construction Spend`,
        description: isAr
          ? `تتركز أعلى تكلفة تنفيذ في '${topReg[0]}' بإجمالي ${fmtNum(topReg[1].actual, 0)} عبر ${topReg[1].count} سجل، مقارنة بـ ${fmtNum(lowReg[1].actual, 0)} في '${lowReg[0]}'. التوصية: تعزيز الرقابة الميدانية وسلاسل توريد الخامات في '${topReg[0]}'.`
          : `'${topReg[0]}' accounts for ${fmtNum(topReg[1].actual, 0)} across ${topReg[1].count} records vs ${fmtNum(lowReg[1].actual, 0)} in '${lowReg[0]}'. Recommendation: Strengthen site supply-chain oversight in '${topReg[0]}'.`,
        severity: 'positive',
      })
    }

    const topTypeEntry = Array.from(byType.entries()).sort((a, b) => b[1].actual - a[1].actual)[0]
    const lowTypeEntry = Array.from(byType.entries()).sort((a, b) => a[1].actual - b[1].actual)[0]
    const topContEntry = Array.from(byContractor.entries()).sort((a, b) => b[1].actual - a[1].actual)[0]
    const lowContEntry = Array.from(byContractor.entries()).sort((a, b) => a[1].actual - b[1].actual)[0]

    const dashboardCards: Array<{ title: string; description: string; severity?: 'danger' | 'warning' | 'positive' }> = [
      {
        title: isAr
          ? 'قراءة لوحة التحكم (1/4) — الموقف المالي ورقابة التكاليف'
          : 'Dashboard Readout (1/4) — Financial & Cost Control Status',
        description: isAr
          ? `تبلغ قيمة المقايسات/الميزانية المعتمدة ${fmtNum(totalBudget, 0)} مقابل تكلفة فعلية ${fmtNum(totalActualCost, 0)}${
              hasEvmProgress ? `، بمؤشر كفاءة تكلفة (CPI = ${cpi.toFixed(2)})` : `، بانحراف قدره ${fmtNum(totalVariance, 0)} (+${variancePct}%)`
            }.`
          : `Approved BOQ/budget is ${fmtNum(totalBudget, 0)} vs ${fmtNum(totalActualCost, 0)} actual cost${
              hasEvmProgress ? ` (CPI = ${cpi.toFixed(2)})` : ` (${fmtNum(totalVariance, 0)} / +${variancePct}% variance)`
            }.`,
        severity: (hasEvmProgress ? cpi < 0.98 : totalVariance > 0) ? 'danger' : 'positive',
      },
      {
        title: isAr
          ? 'قراءة لوحة التحكم (2/4) — الموقف الزمني ونسب الإنجاز'
          : 'Dashboard Readout (2/4) — Schedule & Progress Status',
        description: isAr
          ? `${
              hasEvmProgress
                ? `متوسط الإنجاز الفعلي ${avgActualProg}% مقابل ${avgPlannedProg}% مخطط (مؤشر SPI = ${spi.toFixed(2)})، مع `
                : ''
            }رصد ${fmtNum(delayedProjectsCount)} من أصل ${fmtNum(rowCount)} (${delayRatePct}%) متأخر عن الجدول الزمني المخطط.`
          : `${
              hasEvmProgress
                ? `Average actual progress is ${avgActualProg}% vs ${avgPlannedProg}% planned (SPI = ${spi.toFixed(2)}), with `
                : ''
            }${fmtNum(delayedProjectsCount)} of ${fmtNum(rowCount)} (${delayRatePct}%) behind schedule.`,
        severity: Number(delayRatePct) > 25 ? 'warning' : 'positive',
      },
    ]

    if (topTypeEntry && lowTypeEntry) {
      dashboardCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (3/4) — توزيع الإنفاق حسب البنود / القطاعات'
          : 'Dashboard Readout (3/4) — Expenditure by Discipline / Sector',
        description: isAr
          ? `تتصدر أعمال '${topTypeEntry[0]}' حجم الإنفاق الفعلي بقيمة ${fmtNum(topTypeEntry[1].actual, 0)} (${Math.round((topTypeEntry[1].count / rowCount) * 100)}% من السجلات)، وصولاً إلى '${lowTypeEntry[0]}' بقيمة ${fmtNum(lowTypeEntry[1].actual, 0)}.`
          : `'${topTypeEntry[0]}' leads actual expenditure at ${fmtNum(topTypeEntry[1].actual, 0)} (${Math.round((topTypeEntry[1].count / rowCount) * 100)}% of records), down to '${lowTypeEntry[0]}' at ${fmtNum(lowTypeEntry[1].actual, 0)}.`,
        severity: 'positive',
      })
    }

    if (topContEntry && lowContEntry) {
      dashboardCards.push({
        title: isAr
          ? 'قراءة لوحة التحكم (4/4) — مقارنة حجم عقود المقاولين'
          : 'Dashboard Readout (4/4) — Contractor Volume Comparison',
        description: isAr
          ? `يستحوذ المقاول '${topContEntry[0]}' على أعلى حجم أعمال منفذة بقيمة ${fmtNum(topContEntry[1].actual, 0)} (${topContEntry[1].count} سجل)، مقابل ${fmtNum(lowContEntry[1].actual, 0)} للمقاول '${lowContEntry[0]}'.`
          : `'${topContEntry[0]}' holds the largest executed volume at ${fmtNum(topContEntry[1].actual, 0)} (${topContEntry[1].count} records), compared to ${fmtNum(lowContEntry[1].actual, 0)} for '${lowContEntry[0]}'.`,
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
  // 4. وضع تحليل المبيعات والتجارة والتجزئة والبيانات العامة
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

  if (kpis.length > 0) {
    const kpiCards = kpis.map((k, idx) => ({
      title: isAr
        ? `قراءة لوحة التحكم (${idx + 1}/${kpis.length}) — ${k.title}`
        : `Dashboard KPI (${idx + 1}/${kpis.length}) — ${k.title}`,
      description: isAr
        ? `سجل مؤشر '${k.title}' في لوحة التحكم قيمة إجمالية قدرها ${k.value} (${k.change}).`
        : `'${k.title}' recorded a dashboard value of ${k.value} (${k.change}).`,
      severity: (k.isNegative ? 'danger' : 'positive') as 'danger' | 'positive',
    }))
    insights.unshift(...kpiCards)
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

export type BilingualAnalysisResult = {
  ar: LocalAnalysisResult
  en: LocalAnalysisResult
}

export async function analyzeSpreadsheetBilingual(file: File): Promise<BilingualAnalysisResult> {
  const [ar, en] = await Promise.all([
    analyzeSpreadsheetClientSide(file, 'ar'),
    analyzeSpreadsheetClientSide(file, 'en'),
  ])
  return { ar, en }
}