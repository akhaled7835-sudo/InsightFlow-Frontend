"use client";

import { useState, useMemo, useEffect } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Factory,
  CheckCircle2,
  SlidersHorizontal,
  TrendingDown,
  Database,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import {
  TEXTILE_TEMPLATES,
  downloadStageCsvTemplate,
  type TextileStageTemplate,
} from "@/lib/textile-templates";

type StoredDataset = {
  id: string;
  name: string;
  columnNames?: string[];
  sampleRows?: Record<string, any>[];
  uploadedAt?: string;
};

type StageComputed = {
  stage: TextileStageTemplate;
  source: "real" | "demo";
  fileName?: string;
  metrics: {
    goodOutput: number;
    wastePct: number;
    defectPct: number;
    costPerUnit: number;
    topIssue: string;
  };
};

// كلمات مفتاحية للتعرف التلقائي على نوع ملف كل مرحلة
const STAGE_KEYWORDS: Record<string, string[]> = {
  spinning: [
    "spin", "weave", "weaving", "loom", "yarn", "cotton", "fabric",
    "غزل", "نسيج", "نول", "خيط", "قماش خام",
  ],
  dyeing: [
    "dye", "dyeing", "finish", "finishing", "color", "shade", "wash",
    "صباغ", "تجهيز", "لون", "ماكينة صباغة",
  ],
  cutting: [
    "cut", "sew", "sewing", "pack", "packaging", "garment", "shirt", "line",
    "تفصيل", "حياك", "تعبئ", "قص", "خياط", "قطع",
  ],
};

function toNum(val: any): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.-]/g, "");
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function findColumn(cols: string[], patterns: string[]): string | undefined {
  return cols.find((c) => {
    const lower = c.toLowerCase();
    return patterns.some((p) => lower.includes(p));
  });
}

function computeMetricsFromDataset(
  stage: TextileStageTemplate,
  ds: StoredDataset
) {
  const rows = Array.isArray(ds.sampleRows) ? ds.sampleRows : [];
  if (rows.length === 0) return stage.sampleMetrics;

  const cols =
    ds.columnNames && ds.columnNames.length > 0
      ? ds.columnNames
      : Object.keys(rows[0] || {});

  const outputCol = findColumn(cols, [
    "good", "output", "qty", "quantity", "produced", "production",
    "سليم", "إنتاج", "كمية", "ناتج",
  ]);
  const wasteCol = findColumn(cols, [
    "waste", "scrap", "loss", "reject",
    "هالك", "فاقد", "عيب", "مرفوض",
  ]);
  const defectCol = findColumn(cols, [
    "defect", "second", "b-grade", "grade_b",
    "درجة ثانية", "معيب", "فرز",
  ]);
  const costCol = findColumn(cols, [
    "cost", "price", "unit_cost",
    "تكلف", "سعر",
  ]);
  const issueCol = findColumn(cols, [
    "issue", "reason", "note", "cause", "problem", "status",
    "سبب", "ملاحظ", "مشكلة", "حالة",
  ]);

  let totalOutput = 0;
  let totalWaste = 0;
  let totalDefect = 0;
  let costSum = 0;
  let costCount = 0;
  const issueCounts: Record<string, number> = {};

  for (const r of rows) {
    if (outputCol) totalOutput += toNum(r[outputCol]);
    if (wasteCol) totalWaste += toNum(r[wasteCol]);
    if (defectCol) totalDefect += toNum(r[defectCol]);
    if (costCol) {
      const c = toNum(r[costCol]);
      if (c > 0) {
        costSum += c;
        costCount += 1;
      }
    }
    if (issueCol && r[issueCol]) {
      const k = String(r[issueCol]).trim();
      if (k) issueCounts[k] = (issueCounts[k] || 0) + 1;
    }
  }

  // لو عمود الهالك نسب مئوية جاهزة (متوسطها أقل من 100 وأقل من 15 غالباً) أو كميات
  const isWastePctColumn = wasteCol
    ? wasteCol.includes("%") || wasteCol.toLowerCase().includes("pct")
    : false;

  const avgWaste = rows.length > 0 ? totalWaste / rows.length : 0;
  const wastePct = isWastePctColumn
    ? Number(avgWaste.toFixed(1))
    : totalOutput > 0
      ? Number(((totalWaste / (totalOutput + totalWaste)) * 100).toFixed(1))
      : Number(avgWaste.toFixed(1));

  const isDefectPctColumn = defectCol
    ? defectCol.includes("%") || defectCol.toLowerCase().includes("pct")
    : false;

  const defectPct = defectCol
    ? isDefectPctColumn
      ? Number((totalDefect / rows.length).toFixed(1))
      : totalOutput > 0
        ? Number(((totalDefect / totalOutput) * 100).toFixed(1))
        : 0
    : stage.sampleMetrics.defectPct;

  const topIssueEntry = Object.entries(issueCounts).sort((a, b) => b[1] - a[1])[0];

  return {
    goodOutput:
      totalOutput > 0 ? Math.round(totalOutput) : stage.sampleMetrics.goodOutput,
    wastePct: wastePct > 0 ? wastePct : stage.sampleMetrics.wastePct,
    defectPct,
    costPerUnit:
      costCount > 0
        ? Number((costSum / costCount).toFixed(1))
        : stage.sampleMetrics.costPerUnit,
    topIssue: topIssueEntry
      ? topIssueEntry[0]
      : `تمت القراءة من الملف (${rows.length} صف)`,
  };
}

function detectStageId(ds: StoredDataset): string | null {
  const haystack = [
    ds.name || "",
    ...(ds.columnNames || []),
  ]
    .join(" ")
    .toLowerCase();

  for (const [stageId, keywords] of Object.entries(STAGE_KEYWORDS)) {
    if (keywords.some((kw) => haystack.includes(kw))) {
      return stageId;
    }
  }
  return null;
}

export default function TextileOverviewClient() {
  const [maxWasteThreshold, setMaxWasteThreshold] = useState<number>(5);
  const [datasets, setDatasets] = useState<StoredDataset[]>([]);

  useEffect(() => {
    try {
      const collected: StoredDataset[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("insightflow_project_files_")) {
          const raw = localStorage.getItem(key);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            collected.push(...parsed);
          }
        }
      }
      // الأحدث أولاً
      collected.sort(
        (a, b) =>
          new Date(b.uploadedAt || 0).getTime() -
          new Date(a.uploadedAt || 0).getTime()
      );
      setDatasets(collected);
    } catch (err) {
      console.error("Failed to read uploaded datasets:", err);
    }
  }, []);

  const stageItems: StageComputed[] = useMemo(() => {
    return TEXTILE_TEMPLATES.map((stage) => {
      const matched = datasets.find((ds) => {
        const detected = detectStageId(ds);
        if (detected === stage.id) return true;
        // تطابق مباشر مع بداية id المرحلة لو الاسم يحتوي الكلمة
        return (ds.name || "").toLowerCase().includes(stage.id.toLowerCase());
      });

      if (matched) {
        return {
          stage,
          source: "real" as const,
          fileName: matched.name,
          metrics: computeMetricsFromDataset(stage, matched),
        };
      }

      return {
        stage,
        source: "demo" as const,
        metrics: stage.sampleMetrics,
      };
    });
  }, [datasets]);

  const realCount = stageItems.filter((s) => s.source === "real").length;

  const alerts = useMemo(() => {
    return stageItems
      .filter((item) => item.metrics.wastePct > maxWasteThreshold)
      .map((item) => ({
        stageId: item.stage.id,
        stageNameAr: item.stage.nameAr,
        wastePct: item.metrics.wastePct,
        thresholdPct: maxWasteThreshold,
        topIssue: item.metrics.topIssue,
        source: item.source,
      }));
  }, [stageItems, maxWasteThreshold]);

  return (
    <DashboardShell activeItem="textile">
      <div className="mx-auto max-w-6xl space-y-6 p-6" dir="rtl">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-primary">
              <Factory className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                لوحة العمليات الصناعية — قطاع الغزل والنسيج
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  realCount > 0
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {realCount > 0
                  ? `متصل بـ ${realCount} من ${TEXTILE_TEMPLATES.length} ملفات حقيقية`
                  : "يعرض بيانات نموذجية — ارفع شيت CSV/Excel للربط التلقائي"}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              نظرة تنفيذية متكاملة على مراحل المصنع
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              يتعرف النظام تلقائياً على أي ملف Excel/CSV مرفوع لكل مرحلة ويعرض أرقامه الفعلية لحظياً.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:items-end">
            {/* Threshold Control */}
            <div className="flex min-w-[240px] flex-col gap-2 rounded-xl border border-border bg-background/60 p-4">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  الحد الأقصى المسموح للهالك
                </span>
                <span className="rounded-md bg-primary/15 px-2 py-0.5 font-bold text-primary">
                  {maxWasteThreshold}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={0.5}
                value={maxWasteThreshold}
                onChange={(e) => setMaxWasteThreshold(Number(e.target.value))}
                className="w-full cursor-pointer accent-primary"
              />
            </div>

            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Upload className="h-3.5 w-3.5" />
              رفع ملف مصنع جديد
            </Link>
          </div>
        </div>

        {/* Live Waste Alerts Banner */}
        {alerts.length > 0 ? (
          <div className="space-y-3">
            {alerts.map((alert) => (
              <div
                key={alert.stageId}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400">
                    <AlertTriangle className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-red-300">
                      تنبيه هالك مرتفع: مرحلة {alert.stageNameAr} تجاوزت الحد المسموح
                    </p>
                    <p className="mt-0.5 text-xs text-red-200/80">
                      نسبة الهالك الحالية:{" "}
                      <strong className="text-red-300">{alert.wastePct}%</strong>{" "}
                      (الحد المسموح {alert.thresholdPct}%) — السبب الأبرز:{" "}
                      {alert.topIssue}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-300">
                  <TrendingDown className="h-3.5 w-3.5" />
                  تحتاج مراجعة فورية
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            <p className="text-sm font-medium text-emerald-300">
              جميع مراحل المصنع تعمل حالياً ضمن الحد المسموح للهالك ({maxWasteThreshold}%).
            </p>
          </div>
        )}

        {/* Cross-Department Production Funnel */}
        <div className="grid gap-4 lg:grid-cols-3">
          {stageItems.map(({ stage, source, fileName, metrics }, idx) => {
            const isOverThreshold = metrics.wastePct > maxWasteThreshold;
            return (
              <div key={stage.id} className="relative flex flex-col">
                <div
                  className={`flex h-full flex-col justify-between rounded-2xl border p-5 transition-colors ${
                    isOverThreshold
                      ? "border-red-500/50 bg-red-500/5"
                      : "border-border bg-card"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">
                        المرحلة {idx + 1}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isOverThreshold
                            ? "bg-red-500/20 text-red-300"
                            : "bg-emerald-500/15 text-emerald-400"
                        }`}
                      >
                        هالك: {metrics.wastePct}%
                      </span>
                    </div>

                    {/* Data Source Badge */}
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px]">
                      <Database
                        className={`h-3 w-3 ${
                          source === "real" ? "text-emerald-400" : "text-muted-foreground"
                        }`}
                      />
                      <span
                        className={
                          source === "real"
                            ? "truncate font-medium text-emerald-400"
                            : "text-muted-foreground"
                        }
                        title={fileName}
                      >
                        {source === "real" ? `بيانات حقيقية: ${fileName}` : "بيانات نموذجية"}
                      </span>
                    </div>

                    <h2 className="mt-2 text-lg font-bold">{stage.nameAr}</h2>
                    <p className="text-xs text-muted-foreground">{stage.nameEn}</p>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-background/60 p-3">
                        <p className="text-[11px] text-muted-foreground">الإنتاج السليم</p>
                        <p className="mt-1 text-base font-bold">
                          {metrics.goodOutput.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-muted-foreground">{stage.unitAr}</p>
                      </div>
                      <div className="rounded-xl bg-background/60 p-3">
                        <p className="text-[11px] text-muted-foreground">تكلفة الوحدة</p>
                        <p className="mt-1 text-base font-bold">
                          {metrics.costPerUnit} ج.م
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          درجة ثانية: {metrics.defectPct}%
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 rounded-lg bg-secondary/40 p-2.5 text-xs text-muted-foreground">
                      <strong className="text-foreground">أبرز ملاحظة:</strong>{" "}
                      {metrics.topIssue}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadStageCsvTemplate(stage)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background/80 px-3 py-2 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                  >
                    <Download className="h-3.5 w-3.5" />
                    تحميل شيت نموذج المرحلة (CSV)
                  </button>
                </div>

                {idx < stageItems.length - 1 && (
                  <div className="pointer-events-none hidden items-center justify-center lg:absolute lg:-left-3 lg:top-1/2 lg:flex lg:-translate-y-1/2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-primary shadow">
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </DashboardShell>
  );
}