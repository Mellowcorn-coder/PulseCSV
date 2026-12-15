import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { aggregateBarData } from '@/engine/queryEngine';
import { formatMetricValue } from '@/lib/utils';
import type {
  AggregationType,
  BarChartConfig,
  ColumnFormat,
  ColumnMapping,
  CrossFilter,
  CsvRow,
} from '@/types/dataset';

interface BarChartCardProps {
  rows: CsvRow[];
  mappings: ColumnMapping[];
  config: BarChartConfig;
  crossFilter: CrossFilter | null;
  onConfigChange: (next: BarChartConfig) => void;
  onToggleCrossFilter: (next: CrossFilter) => void;
}

export function BarChartCard({
  rows,
  mappings,
  config,
  crossFilter,
  onConfigChange,
  onToggleCrossFilter,
}: BarChartCardProps) {
  const categoryOptions = useMemo(
    () =>
      mappings.filter(
        (m) => m.role === 'category' || m.role === 'label'
      ),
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

  const data = useMemo(() => aggregateBarData(rows, config), [rows, config]);

  const activeCategoryName =
    crossFilter?.columnKey === config.categoryKey ? crossFilter.value : null;

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Category Breakdown</CardTitle>
            <CardDescription className="mt-1">
              Click any bar to cross-filter the dashboard & table
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {categoryOptions.length > 0 && (
              <Select
                value={config.categoryKey}
                onValueChange={(v) => onConfigChange({ ...config, categoryKey: v })}
              >
                <SelectTrigger className="w-[130px]">
                  <SelectValue placeholder="Category" />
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
              <SelectTrigger className="w-[125px]">
                <SelectValue placeholder="Metric" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__count__">Record Count</SelectItem>
                {metricOptions.map((m) => (
                  <SelectItem key={m.sourceKey} value={m.sourceKey}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {config.metricKey !== '__count__' && (
              <Select
                value={config.aggregation}
                onValueChange={(v) =>
                  onConfigChange({ ...config, aggregation: v as AggregationType })
                }
              >
                <SelectTrigger className="w-[82px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sum">Sum</SelectItem>
                  <SelectItem value="avg">Avg</SelectItem>
                  <SelectItem value="max">Max</SelectItem>
                  <SelectItem value="min">Min</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pt-1">
        {data.length === 0 ? (
          <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
            Map at least one Category or Label column to render the bar chart.
          </div>
        ) : (
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  interval={0}
                  tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 12)}…` : v)}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
                />
                <Tooltip
                  cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as {
                      name: string;
                      value: number;
                      count: number;
                    };
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <div className="font-semibold text-foreground">{item.name}</div>
                        <div className="mt-1 flex items-center justify-between gap-4 tabular-nums">
                          <span className="text-muted-foreground">
                            {config.metricKey === '__count__'
                              ? 'Records'
                              : selectedMetric?.label ?? 'Value'}
                          </span>
                          <span className="font-semibold text-foreground">
                            {formatMetricValue(item.value, valueFormat)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-muted-foreground tabular-nums">
                          <span>Rows</span>
                          <span>{item.count.toLocaleString()}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="value"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    if (entry?.name && config.categoryKey) {
                      onToggleCrossFilter({
                        columnKey: config.categoryKey,
                        value: String(entry.name),
                        source: 'bar',
                      });
                    }
                  }}
                >
                  {data.map((entry) => {
                    const dimmed =
                      activeCategoryName !== null && activeCategoryName !== entry.name;
                    return (
                      <Cell
                        key={entry.name}
                        fill="var(--chart-1)"
                        fillOpacity={dimmed ? 0.28 : 0.92}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
