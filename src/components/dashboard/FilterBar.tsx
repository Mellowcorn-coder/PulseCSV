import { useMemo, useState } from 'react';
import { Calendar, ChevronDown, Filter, Search, SlidersHorizontal, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { extractDateBounds, extractDistinctCategoryValues } from '@/engine/queryEngine';
import type { ColumnMapping, CsvRow, FilterState } from '@/types/dataset';

interface FilterBarProps {
  rows: CsvRow[];
  mappings: ColumnMapping[];
  filters: FilterState;
  filtersActive: boolean;
  onSearchChange: (value: string) => void;
  onToggleCategoryValue: (columnKey: string, value: string) => void;
  onClearCategory: (columnKey: string) => void;
  onDateRangeChange: (start?: string, end?: string, dateColumnKey?: string) => void;
  onMetricRangeChange: (columnKey: string, min?: number, max?: number) => void;
  onClearCrossFilter: () => void;
  onResetAll: () => void;
}

export function FilterBar({
  rows,
  mappings,
  filters,
  filtersActive,
  onSearchChange,
  onToggleCategoryValue,
  onClearCategory,
  onDateRangeChange,
  onMetricRangeChange,
  onClearCrossFilter,
  onResetAll,
}: FilterBarProps) {
  const [catQuery, setCatQuery] = useState('');

  const activeMappings = useMemo(
    () => mappings.filter((m) => m.role !== 'ignore'),
    [mappings]
  );
  const categoryCols = useMemo(
    () => activeMappings.filter((m) => m.role === 'category').slice(0, 4),
    [activeMappings]
  );
  const dateCol = useMemo(
    () => activeMappings.find((m) => m.role === 'date'),
    [activeMappings]
  );
  const metricCols = useMemo(
    () => activeMappings.filter((m) => m.role === 'metric').slice(0, 3),
    [activeMappings]
  );

  const dateBounds = useMemo(
    () => (dateCol ? extractDateBounds(rows, dateCol.sourceKey) : {}),
    [rows, dateCol]
  );

  const categoryOptionsMap = useMemo(() => {
    const map: Record<string, Array<{ value: string; count: number }>> = {};
    for (const col of categoryCols) {
      map[col.sourceKey] = extractDistinctCategoryValues(rows, col.sourceKey, 100);
    }
    return map;
  }, [rows, categoryCols]);

  const labelByKey = useMemo(
    () => Object.fromEntries(mappings.map((m) => [m.sourceKey, m.label || m.sourceKey])),
    [mappings]
  );

  return (
    <div className="rounded-xl border bg-card p-3.5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Global search */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filters.search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search across all visible fields..."
            className="pl-9 pr-8 h-9"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category multi-select filter popovers */}
        {categoryCols.map((col) => {
          const selected = filters.categories[col.sourceKey] ?? [];
          const options = categoryOptionsMap[col.sourceKey] ?? [];
          const filteredOptions = catQuery
            ? options.filter((o) => o.value.toLowerCase().includes(catQuery.toLowerCase()))
            : options;

          return (
            <Popover key={col.sourceKey} onOpenChange={(open) => !open && setCatQuery('')}>
              <PopoverTrigger asChild>
                <Button
                  variant={selected.length > 0 ? 'secondary' : 'outline'}
                  size="sm"
                  className="h-9 gap-1.5 text-xs"
                >
                  <Filter className="h-3.5 w-3.5 opacity-70" />
                  <span>{col.label}</span>
                  {selected.length > 0 && (
                    <Badge variant="blue" className="ml-0.5 px-1.5 py-0 text-[10px]">
                      {selected.length}
                    </Badge>
                  )}
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-2.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">{col.label}</span>
                    {selected.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onClearCategory(col.sourceKey)}
                        className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  {options.length > 6 && (
                    <Input
                      value={catQuery}
                      onChange={(e) => setCatQuery(e.target.value)}
                      placeholder="Filter options..."
                      className="h-8 text-xs"
                    />
                  )}
                  <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                    {filteredOptions.map((opt) => {
                      const isChecked = selected.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={() =>
                                onToggleCategoryValue(col.sourceKey, opt.value)
                              }
                            />
                            <span className="truncate">{opt.value}</span>
                          </span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {opt.count}
                          </span>
                        </label>
                      );
                    })}
                    {filteredOptions.length === 0 && (
                      <p className="py-3 text-center text-xs text-muted-foreground">
                        No matching values
                      </p>
                    )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          );
        })}

        {/* Date range popover */}
        {dateCol && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={
                  filters.dateRange.start || filters.dateRange.end ? 'secondary' : 'outline'
                }
                size="sm"
                className="h-9 gap-1.5 text-xs"
              >
                <Calendar className="h-3.5 w-3.5 opacity-70" />
                <span>{dateCol.label}</span>
                {(filters.dateRange.start || filters.dateRange.end) && (
                  <Badge variant="violet" className="px-1.5 py-0 text-[10px]">
                    Active
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Date Range ({dateCol.label})</span>
                {(filters.dateRange.start || filters.dateRange.end) && (
                  <button
                    type="button"
                    onClick={() => onDateRangeChange(undefined, undefined, dateCol.sourceKey)}
                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">From</label>
                  <Input
                    type="date"
                    value={filters.dateRange.start ?? ''}
                    min={dateBounds.minDate}
                    max={dateBounds.maxDate}
                    onChange={(e) =>
                      onDateRangeChange(
                        e.target.value || undefined,
                        filters.dateRange.end,
                        dateCol.sourceKey
                      )
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">To</label>
                  <Input
                    type="date"
                    value={filters.dateRange.end ?? ''}
                    min={dateBounds.minDate}
                    max={dateBounds.maxDate}
                    onChange={(e) =>
                      onDateRangeChange(
                        filters.dateRange.start,
                        e.target.value || undefined,
                        dateCol.sourceKey
                      )
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              {dateBounds.minDate && dateBounds.maxDate && (
                <p className="text-[11px] text-muted-foreground">
                  Dataset spans {dateBounds.minDate} to {dateBounds.maxDate}
                </p>
              )}
            </PopoverContent>
          </Popover>
        )}

        {/* Metric range filter popover */}
        {metricCols.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={
                  Object.keys(filters.metricRanges).length > 0 ? 'secondary' : 'outline'
                }
                size="sm"
                className="h-9 gap-1.5 text-xs"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 opacity-70" />
                <span>Metrics</span>
                {Object.keys(filters.metricRanges).length > 0 && (
                  <Badge variant="emerald" className="px-1.5 py-0 text-[10px]">
                    {Object.keys(filters.metricRanges).length}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 space-y-3">
              <div className="text-xs font-semibold">Metric Range Filters</div>
              <div className="space-y-3">
                {metricCols.map((m) => {
                  const range = filters.metricRanges[m.sourceKey] ?? {};
                  return (
                    <div key={m.sourceKey} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium">{m.label}</span>
                        {(range.min !== undefined || range.max !== undefined) && (
                          <button
                            type="button"
                            onClick={() => onMetricRangeChange(m.sourceKey, undefined, undefined)}
                            className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          type="number"
                          placeholder="Min"
                          value={range.min ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? undefined : Number(e.target.value);
                            onMetricRangeChange(
                              m.sourceKey,
                              Number.isFinite(val) ? val : undefined,
                              range.max
                            );
                          }}
                          className="h-8 text-xs"
                        />
                        <Input
                          type="number"
                          placeholder="Max"
                          value={range.max ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? undefined : Number(e.target.value);
                            onMetricRangeChange(
                              m.sourceKey,
                              range.min,
                              Number.isFinite(val) ? val : undefined
                            );
                          }}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        )}

        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={onResetAll} className="h-9 text-xs text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" />
            Clear all
          </Button>
        )}
      </div>

      {/* Active filter chips */}
      {filtersActive && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t">
          <span className="text-[11px] font-medium text-muted-foreground mr-1">Active:</span>

          {filters.crossFilter && (
            <Badge variant="blue" className="gap-1 pr-1">
              Chart filter: {labelByKey[filters.crossFilter.columnKey] ?? filters.crossFilter.columnKey} ={' '}
              {filters.crossFilter.value}
              <button
                type="button"
                onClick={onClearCrossFilter}
                className="rounded-full p-0.5 hover:bg-blue-500/20 cursor-pointer"
                aria-label="Remove chart cross-filter"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}

          {Object.entries(filters.categories).map(([colKey, values]) =>
            values.map((val) => (
              <Badge key={`${colKey}-${val}`} variant="secondary" className="gap-1 pr-1">
                {labelByKey[colKey] ?? colKey}: {val}
                <button
                  type="button"
                  onClick={() => onToggleCategoryValue(colKey, val)}
                  className="rounded-full p-0.5 hover:bg-muted-foreground/20 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))
          )}

          {(filters.dateRange.start || filters.dateRange.end) && (
            <Badge variant="violet" className="gap-1 pr-1">
              Date: {filters.dateRange.start ?? '…'} → {filters.dateRange.end ?? '…'}
              <button
                type="button"
                onClick={() => onDateRangeChange(undefined, undefined)}
                className="rounded-full p-0.5 hover:bg-violet-500/20 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}

          {Object.entries(filters.metricRanges).map(([colKey, range]) => (
            <Badge key={colKey} variant="emerald" className="gap-1 pr-1">
              {labelByKey[colKey] ?? colKey}: {range.min ?? '−∞'} to {range.max ?? '+∞'}
              <button
                type="button"
                onClick={() => onMetricRangeChange(colKey, undefined, undefined)}
                className="rounded-full p-0.5 hover:bg-emerald-500/20 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
