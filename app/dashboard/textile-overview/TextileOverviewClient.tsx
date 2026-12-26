"use client";

import { useState, useMemo } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Factory,
  CheckCircle2,
  SlidersHorizontal,
  TrendingDown,
} from "lucide-react";
import {
  TEXTILE_TEMPLATES,
  evaluateWasteAlerts,
  downloadStageCsvTemplate,
} from "@/lib/textile-templates";

export default function TextileOverviewClient() {
  const [maxWasteThreshold, setMaxWasteThreshold] = useState<number>(5);

  const alerts = useMemo(
    () => evaluateWasteAlerts(TEXTILE_TEMPLATES, maxWasteThreshold),
    [maxWasteThreshold]
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <Factory className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              لوحة العمليات الصناعية — قطاع الغزل والنسيج
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            نظرة تنفيذية متكاملة على مراحل المصنع
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            ربط مباشر بين الغزل والنسيج، التجهيز والصباغة، والتفصيل والتعبئة لرصد الهالك والتكلفة لحظياً.
          </p>
        </div>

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
        {TEXTILE_TEMPLATES.map((stage, idx) => {
          const isOverThreshold = stage.sampleMetrics.wastePct > maxWasteThreshold;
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
                  <div className="flex items-center justify-between">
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
                      هالك: {stage.sampleMetrics.wastePct}%
                    </span>
                  </div>

                  <h2 className="mt-4 text-lg font-bold">{stage.nameAr}</h2>
                  <p className="text-xs text-muted-foreground">{stage.nameEn}</p>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-background/60 p-3">
                      <p className="text-[11px] text-muted-foreground">الإنتاج السليم</p>
                      <p className="mt-1 text-base font-bold">
                        {stage.sampleMetrics.goodOutput.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-muted-foreground">{stage.unitAr}</p>
                    </div>
                    <div className="rounded-xl bg-background/60 p-3">
                      <p className="text-[11px] text-muted-foreground">تكلفة الوحدة</p>
                      <p className="mt-1 text-base font-bold">
                        {stage.sampleMetrics.costPerUnit} ج.م
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        درجة ثانية: {stage.sampleMetrics.defectPct}%
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 rounded-lg bg-secondary/40 p-2.5 text-xs text-muted-foreground">
                    <strong className="text-foreground">أبرز ملاحظة:</strong>{" "}
                    {stage.sampleMetrics.topIssue}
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

              {idx < TEXTILE_TEMPLATES.length - 1 && (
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
  );
}