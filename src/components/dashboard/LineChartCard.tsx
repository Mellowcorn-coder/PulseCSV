import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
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
import { aggregateLineData } from '@/engine/queryEngine';
import { formatMetricValue } from '@/lib/utils';
import type {
  ColumnFormat,
  ColumnMapping,
  CsvRow,
  LineChartConfig,
  TimeGranularity,
} from '@/types/dataset';

interface LineChartCardProps {
  rows: CsvRow[];
  mappings: ColumnMapping[];
  config: LineChartConfig;
  onConfigChange: (next: LineChartConfig) => void;
}

export function LineChartCard({
  rows,
  mappings,
  config,
  onConfigChange,
}: LineChartCardProps) {
  const dateOptions = useMemo(
    () => mappings.filter((m) => m.role === 'date'),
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

  const data = useMemo(() => aggregateLineData(rows, config), [rows, config]);

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Trend Over Time</CardTitle>
            <CardDescription className="mt-1">
              Chronological progression grouped by {config.granularity}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {dateOptions.length > 1 && (
              <Select
                value={config.dateKey}
                onValueChange={(v) => onConfigChange({ ...config, dateKey: v })}
              >
                <SelectTrigger className="w-[120px]">
                  <SelectValue placeholder="Date field" />
                </SelectTrigger>
                <SelectContent>
                  {dateOptions.map((d) => (
                    <SelectItem key={d.sourceKey} value={d.sourceKey}>
                      {d.label}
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

            <Select
              value={config.granularity}
              onValueChange={(v) =>
                onConfigChange({ ...config, granularity: v as TimeGranularity })
              }
            >
              <SelectTrigger className="w-[95px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="day">Daily</SelectItem>
                <SelectItem value="week">Weekly</SelectItem>
                <SelectItem value="month">Monthly</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pt-1">
        {!config.dateKey || data.length === 0 ? (
          <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed px-4 text-center text-xs text-muted-foreground">
            {dateOptions.length === 0
              ? 'No Date column mapped. Assign a column to "Date / Time" in Mapping to unlock time-series trends.'
              : 'No valid date rows match the current filters.'}
          </div>
        ) : (
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                <defs>
                  <linearGradient id="pulseLineFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={20}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as {
                      label: string;
                      value: number;
                      count: number;
                    };
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <div className="font-semibold text-foreground">{item.label}</div>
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
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--chart-1)"
                  strokeWidth={2.25}
                  fill="url(#pulseLineFill)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--background)' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
