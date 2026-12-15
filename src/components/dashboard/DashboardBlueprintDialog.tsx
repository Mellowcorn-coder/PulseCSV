import { useEffect, useState } from 'react';
import { Check, LayoutTemplate, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { DashboardBlueprint } from '@/engine/analyticsInsights';
import type { ColumnMapping, DashboardViewConfigs, TimeGranularity } from '@/types/dataset';

interface DashboardBlueprintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  blueprint: DashboardBlueprint;
  mappings: ColumnMapping[];
  currentConfigs: DashboardViewConfigs;
  onApply: (params: {
    kpiKeys: string[];
    chartConfigs: DashboardViewConfigs;
  }) => void;
}

export function DashboardBlueprintDialog({
  open,
  onOpenChange,
  blueprint,
  mappings,
  currentConfigs,
  onApply,
}: DashboardBlueprintDialogProps) {
  const [draft, setDraft] = useState<DashboardBlueprint>(blueprint);

  useEffect(() => {
    if (open) {
      setDraft(blueprint);
    }
  }, [open, blueprint]);

  const active = mappings.filter((m) => m.role !== 'ignore');
  const metricCols = active.filter((m) => m.role === 'metric');
  const categoryCols = active.filter((m) => m.role === 'category' || m.role === 'label');

  const handleApply = () => {
    const kpiKeys = draft.kpis.filter((k) => k.accepted).map((k) => k.columnKey);
    const nextConfigs: DashboardViewConfigs = { ...currentConfigs };

    for (const chart of draft.charts) {
      if (!chart.accepted) continue;
      if (chart.config.slot === 'line') nextConfigs.line = chart.config.value;
      if (chart.config.slot === 'bar') nextConfigs.bar = chart.config.value;
      if (chart.config.slot === 'donut') nextConfigs.donut = chart.config.value;
    }

    onApply({ kpiKeys, chartConfigs: nextConfigs });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col overflow-hidden p-0 gap-0">
        <DialogHeader className="border-b px-6 py-4 bg-muted/20">
          <DialogTitle className="flex items-center gap-2">
            <LayoutTemplate className="h-4 w-4 text-blue-500" />
            AI Dashboard Blueprint
          </DialogTitle>
          <DialogDescription className="mt-1">
            {draft.summary} Accept, reject, or customize each recommendation before applying.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* KPIs */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recommended KPI Metrics
            </h4>
            {draft.kpis.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No numeric metric columns mapped. Matching Records KPI will still display.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.kpis.map((kpi, idx) => (
                  <label
                    key={kpi.columnKey}
                    className="flex items-start justify-between gap-3 rounded-lg border p-3 hover:bg-muted/20 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        checked={kpi.accepted}
                        onCheckedChange={(checked) =>
                          setDraft((prev) => ({
                            ...prev,
                            kpis: prev.kpis.map((item, i) =>
                              i === idx ? { ...item, accepted: Boolean(checked) } : item
                            ),
                          }))
                        }
                        className="mt-0.5"
                      />
                      <div>
                        <div className="text-xs font-semibold flex items-center gap-2">
                          <span>{kpi.label}</span>
                          <Badge variant="emerald" className="text-[10px] font-mono">
                            {kpi.aggregation.toUpperCase()}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {kpi.reason}
                        </p>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Charts */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recommended Visualizations
            </h4>
            {draft.charts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Not enough Date or Category columns mapped to generate chart recommendations.
              </p>
            ) : (
              <div className="space-y-2.5">
                {draft.charts.map((chart, idx) => (
                  <div
                    key={chart.slot}
                    className="rounded-lg border p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <Checkbox
                          checked={chart.accepted}
                          onCheckedChange={(checked) =>
                            setDraft((prev) => ({
                              ...prev,
                              charts: prev.charts.map((item, i) =>
                                i === idx ? { ...item, accepted: Boolean(checked) } : item
                              ),
                            }))
                          }
                          className="mt-0.5"
                        />
                        <div>
                          <div className="text-xs font-semibold flex items-center gap-2">
                            <span>{chart.title}</span>
                            <Badge variant="blue" className="text-[10px] uppercase">
                              {chart.slot}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {chart.reason}
                          </p>
                        </div>
                      </label>
                    </div>

                    {chart.accepted && (
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        {chart.config.slot === 'line' && (
                          <Select
                            value={chart.config.value.granularity}
                            onValueChange={(v) =>
                              setDraft((prev) => ({
                                ...prev,
                                charts: prev.charts.map((item, i) =>
                                  i === idx && item.config.slot === 'line'
                                    ? {
                                        ...item,
                                        config: {
                                          slot: 'line',
                                          value: {
                                            ...item.config.value,
                                            granularity: v as TimeGranularity,
                                          },
                                        },
                                      }
                                    : item
                                ),
                              }))
                            }
                          >
                            <SelectTrigger className="w-[115px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="day">Daily</SelectItem>
                              <SelectItem value="week">Weekly</SelectItem>
                              <SelectItem value="month">Monthly</SelectItem>
                            </SelectContent>
                          </Select>
                        )}

                        {(chart.config.slot === 'bar' || chart.config.slot === 'donut') && (
                          <Select
                            value={chart.config.value.categoryKey}
                            onValueChange={(v) =>
                              setDraft((prev) => ({
                                ...prev,
                                charts: prev.charts.map((item, i) => {
                                  if (i !== idx) return item;
                                  if (item.config.slot === 'bar') {
                                    return {
                                      ...item,
                                      config: {
                                        slot: 'bar',
                                        value: { ...item.config.value, categoryKey: v },
                                      },
                                    };
                                  }
                                  if (item.config.slot === 'donut') {
                                    return {
                                      ...item,
                                      config: {
                                        slot: 'donut',
                                        value: { ...item.config.value, categoryKey: v },
                                      },
                                    };
                                  }
                                  return item;
                                }),
                              }))
                            }
                          >
                            <SelectTrigger className="w-[155px]">
                              <SelectValue placeholder="Category" />
                            </SelectTrigger>
                            <SelectContent>
                              {categoryCols.map((c) => (
                                <SelectItem key={c.sourceKey} value={c.sourceKey}>
                                  {c.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}

                        <Select
                          value={chart.config.value.metricKey}
                          onValueChange={(v) =>
                            setDraft((prev) => ({
                              ...prev,
                              charts: prev.charts.map((item, i) => {
                                if (i !== idx) return item;
                                const metric = metricCols.find((m) => m.sourceKey === v);
                                const agg =
                                  v === '__count__' ? 'count' : (metric?.aggregation ?? 'sum');
                                if (item.config.slot === 'line') {
                                  return {
                                    ...item,
                                    config: {
                                      slot: 'line',
                                      value: {
                                        ...item.config.value,
                                        metricKey: v,
                                        aggregation: agg,
                                      },
                                    },
                                  };
                                }
                                if (item.config.slot === 'bar') {
                                  return {
                                    ...item,
                                    config: {
                                      slot: 'bar',
                                      value: {
                                        ...item.config.value,
                                        metricKey: v,
                                        aggregation: agg,
                                      },
                                    },
                                  };
                                }
                                return {
                                  ...item,
                                  config: {
                                    slot: 'donut',
                                    value: {
                                      ...item.config.value,
                                      metricKey: v,
                                      aggregation: agg,
                                    },
                                  },
                                };
                              }),
                            }))
                          }
                        >
                          <SelectTrigger className="w-[155px]">
                            <SelectValue placeholder="Metric" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__count__">Record Count</SelectItem>
                            {metricCols.map((m) => (
                              <SelectItem key={m.sourceKey} value={m.sourceKey}>
                                {m.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t bg-muted/20 px-6 py-3.5 flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-blue-500" />
            Built from statistical coverage & variance
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleApply} className="gap-1.5">
              <Check className="h-4 w-4" />
              Apply Dashboard Layout
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
