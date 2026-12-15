import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pin, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  aggregateBarData,
  aggregateDonutData,
  aggregateLineData,
} from '@/engine/queryEngine';
import { formatMetricValue } from '@/lib/utils';
import type {
  ColumnFormat,
  ColumnMapping,
  CsvRow,
  PinnedChartWidget,
} from '@/types/dataset';

interface PinnedChartsSectionProps {
  widgets: PinnedChartWidget[];
  rows: CsvRow[];
  mappings: ColumnMapping[];
  onRemoveWidget: (id: string) => void;
}

const SLICE_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];

function PinnedWidgetCard({
  widget,
  rows,
  mappings,
  onRemove,
}: {
  widget: PinnedChartWidget;
  rows: CsvRow[];
  mappings: ColumnMapping[];
  onRemove: () => void;
}) {
  const metricCol = mappings.find((m) => m.sourceKey === widget.metricKey);
  const valueFormat: ColumnFormat =
    widget.metricKey === '__count__' || widget.aggregation === 'count'
      ? 'number'
      : (metricCol?.format ?? 'number');

  const barData = useMemo(() => {
    if (widget.chartType !== 'bar' || !widget.categoryKey) return [];
    return aggregateBarData(rows, {
      categoryKey: widget.categoryKey,
      metricKey: widget.metricKey,
      aggregation: widget.aggregation,
      limit: widget.limit ?? 8,
    });
  }, [widget, rows]);

  const lineData = useMemo(() => {
    if (widget.chartType !== 'line' || !widget.dateKey) return [];
    return aggregateLineData(rows, {
      dateKey: widget.dateKey,
      metricKey: widget.metricKey,
      aggregation: widget.aggregation,
      granularity: widget.granularity ?? 'month',
    });
  }, [widget, rows]);

  const donutData = useMemo(() => {
    if (widget.chartType !== 'donut' || !widget.categoryKey) return [];
    return aggregateDonutData(rows, {
      categoryKey: widget.categoryKey,
      metricKey: widget.metricKey,
      aggregation: widget.aggregation,
      maxSlices: widget.limit ?? 6,
    });
  }, [widget, rows]);

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-1.5 text-sm truncate">
              <Pin className="h-3.5 w-3.5 text-blue-500 shrink-0" />
              <span className="truncate">{widget.title}</span>
            </CardTitle>
            <CardDescription className="mt-1">
              Pinned AI view · {widget.aggregation.toUpperCase()}
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRemove}
            className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
            aria-label={`Remove ${widget.title}`}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-1">
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {widget.chartType === 'line' ? (
              <AreaChart data={lineData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
                />
                <Tooltip
                  formatter={(v: number) => [formatMetricValue(v, valueFormat), metricCol?.label ?? 'Value']}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  fill="var(--chart-2)"
                  fillOpacity={0.14}
                />
              </AreaChart>
            ) : widget.chartType === 'donut' ? (
              <PieChart>
                <Tooltip
                  formatter={(v: number) => [formatMetricValue(v, valueFormat), metricCol?.label ?? 'Value']}
                />
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="55%"
                  outerRadius="82%"
                  paddingAngle={2}
                >
                  {donutData.map((entry, idx) => (
                    <Cell key={entry.name} fill={SLICE_COLORS[idx % SLICE_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            ) : (
              <BarChart data={barData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 10)}…` : v)}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                  tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
                />
                <Tooltip
                  formatter={(v: number) => [formatMetricValue(v, valueFormat), metricCol?.label ?? 'Value']}
                />
                <Bar dataKey="value" fill="var(--chart-2)" radius={[5, 5, 0, 0]} maxBarSize={42} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export function PinnedChartsSection({
  widgets,
  rows,
  mappings,
  onRemoveWidget,
}: PinnedChartsSectionProps) {
  if (widgets.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Pinned AI Visualizations ({widgets.length})
        </h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {widgets.map((widget) => (
          <PinnedWidgetCard
            key={widget.id}
            widget={widget}
            rows={rows}
            mappings={mappings}
            onRemove={() => onRemoveWidget(widget.id)}
          />
        ))}
      </div>
    </div>
  );
}
