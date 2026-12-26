export type TextileStageId = 'spinning' | 'dyeing' | 'garmenting';

export interface TextileStageTemplate {
  id: TextileStageId;
  nameAr: string;
  nameEn: string;
  unitAr: string;
  defaultMaxWastePct: number;
  columns: { key: string; labelAr: string }[];
  sampleRow: Record<string, string | number>;
  sampleMetrics: {
    inputQty: number;
    goodOutput: number;
    wasteQty: number;
    wastePct: number;
    defectPct: number;
    costPerUnit: number;
    topIssue: string;
  };
}

export const TEXTILE_TEMPLATES: TextileStageTemplate[] = [
  {
    id: 'spinning',
    nameAr: 'الغزل والنسيج',
    nameEn: 'Spinning & Weaving',
    unitAr: 'متر قماش خام',
    defaultMaxWastePct: 4,
    columns: [
      { key: 'date', labelAr: 'التاريخ' },
      { key: 'lot', labelAr: 'رقم التشغيلة (Lot)' },
      { key: 'machine', labelAr: 'رقم النول / الماكينة' },
      { key: 'input_yarn_kg', labelAr: 'الخيوط الخام (كجم)' },
      { key: 'output_meters', labelAr: 'الإنتاج السليم (متر)' },
      { key: 'waste_pct', labelAr: 'نسبة الهالك (%)' },
      { key: 'efficiency_pct', labelAr: 'كفاءة النول (%)' },
      { key: 'cost_per_meter', labelAr: 'تكلفة المتر (ج.م)' },
    ],
    sampleRow: {
      date: '2026-12-20',
      lot: 'SW-101',
      machine: 'Loom-03',
      input_yarn_kg: 1000,
      output_meters: 3840,
      waste_pct: 4.0,
      efficiency_pct: 89.5,
      cost_per_meter: 42.5,
    },
    sampleMetrics: {
      inputQty: 1000,
      goodOutput: 3840,
      wasteQty: 160,
      wastePct: 4.0,
      defectPct: 1.8,
      costPerUnit: 42.5,
      topIssue: 'توقف متكرر في النول رقم 3 (Loom-03)',
    },
  },
  {
    id: 'dyeing',
    nameAr: 'التجهيز والصباغة',
    nameEn: 'Dyeing & Finishing',
    unitAr: 'متر مجهّز',
    defaultMaxWastePct: 5,
    columns: [
      { key: 'date', labelAr: 'التاريخ' },
      { key: 'lot', labelAr: 'رقم التشغيلة (Lot)' },
      { key: 'machine', labelAr: 'ماكينة الصباغة' },
      { key: 'input_meters', labelAr: 'قماش خام داخل (متر)' },
      { key: 'good_meters', labelAr: 'قماش سليم خارج (متر)' },
      { key: 'waste_pct', labelAr: 'نسبة الهالك (%)' },
      { key: 'defect_pct', labelAr: 'درجة ثانية / تالف (%)' },
      { key: 'chem_cost', labelAr: 'تكلفة الكيماويات (ج.م)' },
    ],
    sampleRow: {
      date: '2026-12-21',
      lot: 'DF-204',
      machine: 'Dye-02',
      input_meters: 3840,
      good_meters: 3560,
      waste_pct: 7.3,
      defect_pct: 3.9,
      chem_cost: 18500,
    },
    sampleMetrics: {
      inputQty: 3840,
      goodOutput: 3560,
      wasteQty: 280,
      wastePct: 7.3,
      defectPct: 3.9,
      costPerUnit: 51.2,
      topIssue: 'فرق درجة اللون في ماكينة الصباغة #2 (Dye-02)',
    },
  },
  {
    id: 'garmenting',
    nameAr: 'التفصيل والحياكة والتعبئة',
    nameEn: 'Cut, Sew & Packaging',
    unitAr: 'قطعة نهائية',
    defaultMaxWastePct: 5,
    columns: [
      { key: 'date', labelAr: 'التاريخ' },
      { key: 'lot', labelAr: 'رقم التشغيلة (Lot)' },
      { key: 'line', labelAr: 'خط الإنتاج' },
      { key: 'input_meters', labelAr: 'قماش داخل (متر)' },
      { key: 'good_pieces', labelAr: 'قطع سليمة معبأة' },
      { key: 'waste_pct', labelAr: 'فاقد القص (%)' },
      { key: 'defect_pct', labelAr: 'عيوب الخياطة (%)' },
      { key: 'unit_cost', labelAr: 'تكلفة القطعة (ج.م)' },
    ],
    sampleRow: {
      date: '2026-12-22',
      lot: 'CS-309',
      line: 'Line-A',
      input_meters: 3560,
      good_pieces: 2850,
      waste_pct: 4.6,
      defect_pct: 2.1,
      unit_cost: 118.0,
    },
    sampleMetrics: {
      inputQty: 3560,
      goodOutput: 2850,
      wasteQty: 140,
      wastePct: 4.6,
      defectPct: 2.1,
      costPerUnit: 118.0,
      topIssue: 'تأخر في تسليم خط الخياطة A بالوردية المسائية',
    },
  },
];

export interface WasteAlert {
  stageId: TextileStageId;
  stageNameAr: string;
  wastePct: number;
  thresholdPct: number;
  topIssue: string;
}

export function evaluateWasteAlerts(
  stages: TextileStageTemplate[],
  maxWasteThresholdPct: number
): WasteAlert[] {
  return stages
    .filter((stage) => stage.sampleMetrics.wastePct > maxWasteThresholdPct)
    .map((stage) => ({
      stageId: stage.id,
      stageNameAr: stage.nameAr,
      wastePct: stage.sampleMetrics.wastePct,
      thresholdPct: maxWasteThresholdPct,
      topIssue: stage.sampleMetrics.topIssue,
    }));
}

export function downloadStageCsvTemplate(stage: TextileStageTemplate) {
  const headers = stage.columns.map((c) => c.labelAr).join(',');
  const values = stage.columns.map((c) => stage.sampleRow[c.key] ?? '').join(',');
  const csvContent = `\uFEFF${headers}\n${values}\n`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `InsightFlow-${stage.id}-template.csv`;
  link.click();
  URL.revokeObjectURL(url);
}