import {
  ArrowRight,
  Calendar,
  Eye,
  EyeOff,
  Hash,
  RotateCcw,
  Sparkles,
  Tag,
  Type,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  AggregationType,
  ColumnFormat,
  ColumnMapping,
  ColumnRole,
  DetectedType,
} from '@/types/dataset';

interface ColumnMapperProps {
  mappings: ColumnMapping[];
  onChange: (next: ColumnMapping[]) => void;
  onResetAuto?: () => void;
}

const ROLE_META: Record<
  ColumnRole,
  { label: string; badgeVariant: 'blue' | 'emerald' | 'amber' | 'violet' | 'secondary'; icon: typeof Hash }
> = {
  date: { label: 'Date / Time', badgeVariant: 'violet', icon: Calendar },
  category: { label: 'Category', badgeVariant: 'blue', icon: Tag },
  metric: { label: 'Metric', badgeVariant: 'emerald', icon: Hash },
  label: { label: 'Label / ID', badgeVariant: 'amber', icon: Type },
  ignore: { label: 'Ignore', badgeVariant: 'secondary', icon: EyeOff },
};

const DETECTED_LABEL: Record<DetectedType, string> = {
  date: 'Date',
  currency: 'Currency',
  percent: 'Percent',
  number: 'Number',
  category: 'Category',
  text: 'Text',
};

export function ColumnMapper({ mappings, onChange, onResetAuto }: ColumnMapperProps) {
  const counts = mappings.reduce(
    (acc, m) => {
      acc[m.role]++;
      return acc;
    },
    { date: 0, category: 0, metric: 0, label: 0, ignore: 0 } as Record<ColumnRole, number>
  );

  const updateRow = (sourceKey: string, patch: Partial<ColumnMapping>) => {
    onChange(
      mappings.map((m) => {
        if (m.sourceKey !== sourceKey) return m;
        const next = { ...m, ...patch };
        // Keep sensible format/aggregation defaults when role changes
        if (patch.role) {
          if (patch.role === 'date') {
            next.format = 'date';
            next.aggregation = 'count';
            next.visibleInTable = true;
          } else if (patch.role === 'metric') {
            if (next.format === 'text' || next.format === 'date') {
              next.format =
                next.detectedType === 'currency'
                  ? 'currency'
                  : next.detectedType === 'percent'
                    ? 'percent'
                    : 'number';
            }
            if (next.aggregation === 'count') {
              next.aggregation = next.format === 'percent' ? 'avg' : 'sum';
            }
            next.visibleInTable = true;
          } else if (patch.role === 'category' || patch.role === 'label') {
            next.format = 'text';
            next.aggregation = 'count';
            next.visibleInTable = true;
          } else if (patch.role === 'ignore') {
            next.visibleInTable = false;
          }
        }
        return next;
      })
    );
  };

  return (
    <div className="space-y-3">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-medium text-foreground mr-1">
            <Sparkles className="h-3.5 w-3.5 text-blue-500" />
            Mapped Fields:
          </span>
          <Badge variant="violet">{counts.date} Date</Badge>
          <Badge variant="blue">{counts.category} Category</Badge>
          <Badge variant="emerald">{counts.metric} Metric</Badge>
          <Badge variant="amber">{counts.label} Label</Badge>
          {counts.ignore > 0 && <Badge variant="secondary">{counts.ignore} Ignored</Badge>}
        </div>
        {onResetAuto && (
          <Button variant="ghost" size="sm" onClick={onResetAuto} className="h-7 text-xs">
            <RotateCcw className="h-3.5 w-3.5" />
            Auto-detect
          </Button>
        )}
      </div>

      {/* Dribbble-style 2-sided mapping list */}
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="hidden md:grid md:grid-cols-[0.95fr_24px_2.05fr] items-center gap-3 border-b bg-muted/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <div>Source CSV Column & Samples</div>
          <div />
          <div>Dashboard Field Mapping</div>
        </div>

        <div className="divide-y max-h-[420px] overflow-y-auto">
          {mappings.map((col) => {
            const isIgnored = col.role === 'ignore';
            const roleMeta = ROLE_META[col.role];
            const RoleIcon = roleMeta.icon;

            return (
              <div
                key={col.sourceKey}
                className={cn(
                  'grid grid-cols-1 md:grid-cols-[0.95fr_24px_2.05fr] items-center gap-3 px-4 py-3 transition-colors',
                  isIgnored ? 'bg-muted/25 opacity-65' : 'hover:bg-muted/20'
                )}
              >
                {/* Left: Source column + detected badge + sample values */}
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-foreground truncate max-w-[200px]">
                      {col.sourceKey}
                    </span>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {DETECTED_LABEL[col.detectedType]}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {col.uniqueCount.toLocaleString()} unique
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {col.samples.length > 0 ? (
                      col.samples.map((sample, idx) => (
                        <span
                          key={idx}
                          className="inline-block max-w-[140px] truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                          title={sample}
                        >
                          {sample}
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] italic text-muted-foreground">No non-empty values</span>
                    )}
                  </div>
                </div>

                {/* Middle connector */}
                <div className="hidden md:flex items-center justify-center">
                  <div
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full border',
                      isIgnored
                        ? 'border-border bg-muted text-muted-foreground'
                        : 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                    )}
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </div>

                {/* Right: Target mapping controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Role */}
                  <div className="w-[136px] shrink-0">
                    <Select
                      value={col.role}
                      onValueChange={(v) => updateRow(col.sourceKey, { role: v as ColumnRole })}
                    >
                      <SelectTrigger aria-label={`Role for ${col.sourceKey}`}>
                        <span className="flex items-center gap-1.5 whitespace-nowrap">
                          <RoleIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <SelectValue />
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="date">Date</SelectItem>
                        <SelectItem value="category">Category</SelectItem>
                        <SelectItem value="metric">Metric</SelectItem>
                        <SelectItem value="label">Label / ID</SelectItem>
                        <SelectItem value="ignore">Ignore</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Display label */}
                  <div className="flex-1 min-w-[140px]">
                    <Input
                      value={col.label}
                      disabled={isIgnored}
                      onChange={(e) => updateRow(col.sourceKey, { label: e.target.value })}
                      placeholder="Display name"
                      className="h-8 text-xs"
                      aria-label={`Display label for ${col.sourceKey}`}
                    />
                  </div>

                  {/* Format + Aggregation when Metric, or Table Visibility toggle */}
                  {col.role === 'metric' ? (
                    <>
                      <div className="w-[112px] shrink-0">
                        <Select
                          value={col.format}
                          onValueChange={(v) =>
                            updateRow(col.sourceKey, { format: v as ColumnFormat })
                          }
                        >
                          <SelectTrigger aria-label={`Format for ${col.sourceKey}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="number">Number</SelectItem>
                            <SelectItem value="currency">Currency</SelectItem>
                            <SelectItem value="percent">Percent</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="w-[92px] shrink-0">
                        <Select
                          value={col.aggregation}
                          onValueChange={(v) =>
                            updateRow(col.sourceKey, { aggregation: v as AggregationType })
                          }
                        >
                          <SelectTrigger aria-label={`Aggregation for ${col.sourceKey}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="sum">Sum</SelectItem>
                            <SelectItem value="avg">Avg</SelectItem>
                            <SelectItem value="min">Min</SelectItem>
                            <SelectItem value="max">Max</SelectItem>
                            <SelectItem value="count">Count</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  ) : (
                    <div className="shrink-0 flex items-center justify-end gap-2">
                      {!isIgnored && (
                        <Button
                          variant={col.visibleInTable ? 'outline' : 'ghost'}
                          size="sm"
                          onClick={() =>
                            updateRow(col.sourceKey, { visibleInTable: !col.visibleInTable })
                          }
                          className="h-8 px-2.5 text-xs"
                          title="Toggle visibility in the data table"
                        >
                          {col.visibleInTable ? (
                            <>
                              <Eye className="h-3.5 w-3.5 text-emerald-500" />
                              In Table
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                              Hidden
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
