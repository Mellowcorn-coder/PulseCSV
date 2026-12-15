import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { aggregateDonutData } from '@/engine/queryEngine';
import { cn, formatMetricValue } from '@/lib/utils';
import type {
  ColumnFormat,
  ColumnMapping,
  CrossFilter,
  CsvRow,
  DonutChartConfig,
} from '@/types/dataset';

interface DonutChartCardProps {
  rows: CsvRow[];
  mappings: ColumnMapping[];
  config: DonutChartConfig;
  crossFilter: CrossFilter | null;
  onConfigChange: (next: DonutChartConfig) => void;
  onToggleCrossFilter: (next: CrossFilter) => void;
}

const SLICE_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];

export function DonutChartCard({
  rows,
  mappings,
  config,
  crossFilter,
  onConfigChange,
  onToggleCrossFilter,
}: DonutChartCardProps) {
  const categoryOptions = useMemo(
    () => mappings.filter((m) => m.role === 'category' || m.role === 'label'),
    [mappings]
  );
  const metricOptions = useMemo(
    () => mappings.filter((m) => m.role === 'metric'),
    [mappings]
  );

  const selectedMetric = metricOptions.find((m) => m.sourceKey === config.metricKey);
  const valueFormat: ColumnFormat =
    config.metricKey === '__count__' || config.aggregation === 'count'
      ? 'number'
      : (selectedMetric?.format ?? 'number');

  const data = useMemo(() => aggregateDonutData(rows, config), [rows, config]);
  const totalValue = useMemo(
    () => data.reduce((acc, item) => acc + item.value, 0),
    [data]
  );

  const activeSliceName =
    crossFilter?.columnKey === config.categoryKey ? crossFilter.value : null;

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Share Distribution</CardTitle>
            <CardDescription className="mt-1">
              Click a slice to cross-filter
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {categoryOptions.length > 0 && (
              <Select
                value={config.categoryKey}
                onValueChange={(v) => onConfigChange({ ...config, categoryKey: v })}
              >
                <SelectTrigger className="w-[125px]">
                  <SelectValue placeholder="Dimension" />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c.sourceKey} value={c.sourceKey}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={config.metricKey}
              onValueChange={(v) => {
                const metric = metricOptions.find((m) => m.sourceKey === v);
                onConfigChange({
                  ...config,
                  metricKey: v,
                  aggregation:
                    v === '__count__' ? 'count' : (metric?.aggregation ?? 'sum'),
                });
              }}
            >
              <SelectTrigger className="w-[115px]">
                <SelectValue placeholder="Metric" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__count__">Count</SelectItem>
                {metricOptions.map((m) => (
                  <SelectItem key={m.sourceKey} value={m.sourceKey}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pt-1">
        {data.length === 0 ? (
          <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
            Map a Category column to view distribution.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] items-center gap-2 h-[270px]">
            <div className="relative h-[220px] sm:h-full w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload as {
                        name: string;
                        value: number;
                        percent: number;
                      };
                      return (
                        <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                          <div className="font-semibold text-foreground">{item.name}</div>
                          <div className="mt-1 tabular-nums text-foreground">
                            {formatMetricValue(item.value, valueFormat)} ({item.percent.toFixed(1)}%)
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="60%"
                    outerRadius="84%"
                    paddingAngle={2}
                    strokeWidth={0}
                    className="cursor-pointer"
                    onClick={(entry) => {
                      if (entry?.name && entry.name !== 'Other' && config.categoryKey) {
                        onToggleCrossFilter({
                          columnKey: config.categoryKey,
                          value: String(entry.name),
                          source: 'donut',
                        });
                      }
                    }}
                  >
                    {data.map((entry, idx) => {
                      const dimmed =
                        activeSliceName !== null && activeSliceName !== entry.name;
                      return (
                        <Cell
                          key={entry.name}
                          fill={SLICE_COLORS[idx % SLICE_COLORS.length]}
                          fillOpacity={dimmed ? 0.25 : 0.95}
                        />
                      );
                    })}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              {/* Center readout */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Total
                </span>
                <span className="text-base font-bold tabular-nums text-foreground">
                  {formatMetricValue(totalValue, valueFormat, true)}
                </span>
              </div>
            </div>

            {/* Interactive Legend */}
            <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
              {data.map((entry, idx) => {
                const isSelected = activeSliceName === entry.name;
                const clickable = entry.name !== 'Other';
                return (
                  <button
                    key={entry.name}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (clickable && config.categoryKey) {
                        onToggleCrossFilter({
                          columnKey: config.categoryKey,
                          value: entry.name,
                          source: 'donut',
                        });
                      }
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors',
                      clickable ? 'hover:bg-muted cursor-pointer' : 'opacity-75 cursor-default',
                      isSelected && 'bg-muted ring-1 ring-ring'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                      />
                      <span className="truncate text-foreground">{entry.name}</span>
                    </span>
                    <span className="tabular-nums text-[11px] text-muted-foreground shrink-0">
                      {entry.percent.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
