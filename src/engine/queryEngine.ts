import type {
  AggregationType,
  BarChartConfig,
  ColumnFormat,
  ColumnMapping,
  CsvRow,
  DonutChartConfig,
  FilterState,
  LineChartConfig,
  SortConfig,
  TimeGranularity,
} from '@/types/dataset';
import { parseDateTimestamp, parseNumericValue } from './csvInference';

export interface KpiCardData {
  id: string;
  title: string;
  value: number;
  format: ColumnFormat;
  subtitle: string;
  secondaryLabel: string;
  secondaryValue: string;
  badgeText: string;
}

export interface CategoryAggregatePoint {
  name: string;
  value: number;
  count: number;
}

export interface TimeSeriesPoint {
  bucketKey: string;
  label: string;
  sortTs: number;
  value: number;
  count: number;
}

export interface DonutSlicePoint {
  name: string;
  value: number;
  count: number;
  percent: number;
}

export function hasActiveFilters(filters: FilterState): boolean {
  if (filters.search.trim().length > 0) return true;
  if (filters.crossFilter !== null) return true;
  if (filters.dateRange.start || filters.dateRange.end) return true;
  if (Object.values(filters.categories).some((vals) => vals.length > 0)) return true;
  if (
    Object.values(filters.metricRanges).some(
      (range) => range.min !== undefined || range.max !== undefined
    )
  ) {
    return true;
  }
  return false;
}

export function filterRows(
  rows: CsvRow[],
  mappings: ColumnMapping[],
  filters: FilterState
): CsvRow[] {
  if (!hasActiveFilters(filters)) return rows;

  const activeMappings = mappings.filter((m) => m.role !== 'ignore');
  const searchableKeys = activeMappings.map((m) => m.sourceKey);
  const query = filters.search.trim().toLowerCase();

  const categoryEntries = Object.entries(filters.categories).filter(
    ([, values]) => values.length > 0
  );
  const categorySets = categoryEntries.map(
    ([key, values]) => [key, new Set(values)] as const
  );

  const metricEntries = Object.entries(filters.metricRanges).filter(
    ([, r]) => r.min !== undefined || r.max !== undefined
  );

  const dateColKey =
    filters.dateColumnKey || activeMappings.find((m) => m.role === 'date')?.sourceKey;
  const startTs = filters.dateRange.start ? parseDateTimestamp(filters.dateRange.start) : null;
  const endTsRaw = filters.dateRange.end ? parseDateTimestamp(filters.dateRange.end) : null;
  const endTs = endTsRaw !== null ? endTsRaw + 86_399_999 : null;

  const cross = filters.crossFilter;

  const result: CsvRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // Cross-filter from Bar / Donut click
    if (cross) {
      const cellVal = (row[cross.columnKey] ?? '').trim() || '(Empty)';
      if (cellVal !== cross.value) continue;
    }

    // Category multi-select pills
    let categoryPass = true;
    for (let c = 0; c < categorySets.length; c++) {
      const [colKey, allowed] = categorySets[c];
      const cellVal = (row[colKey] ?? '').trim() || '(Empty)';
      if (!allowed.has(cellVal)) {
        categoryPass = false;
        break;
      }
    }
    if (!categoryPass) continue;

    // Date range
    if (dateColKey && (startTs !== null || endTs !== null)) {
      const ts = parseDateTimestamp(row[dateColKey]);
      if (ts === null) continue;
      if (startTs !== null && ts < startTs) continue;
      if (endTs !== null && ts > endTs) continue;
    }

    // Metric min/max ranges
    let metricPass = true;
    for (let m = 0; m < metricEntries.length; m++) {
      const [colKey, range] = metricEntries[m];
      const num = parseNumericValue(row[colKey]);
      if (num === null) {
        metricPass = false;
        break;
      }
      if (range.min !== undefined && num < range.min) {
        metricPass = false;
        break;
      }
      if (range.max !== undefined && num > range.max) {
        metricPass = false;
        break;
      }
    }
    if (!metricPass) continue;

    // Global search across non-ignored columns
    if (query) {
      let matched = false;
      for (let k = 0; k < searchableKeys.length; k++) {
        const val = row[searchableKeys[k]];
        if (val && val.toLowerCase().includes(query)) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;
    }

    result.push(row);
  }

  return result;
}

export function sortRows(
  rows: CsvRow[],
  sort: SortConfig | null,
  mappings: ColumnMapping[]
): CsvRow[] {
  if (!sort || !sort.columnKey) return rows;

  const mapping = mappings.find((m) => m.sourceKey === sort.columnKey);
  const role = mapping?.role ?? 'label';
  const dir = sort.direction === 'asc' ? 1 : -1;

  const copy = [...rows];
  copy.sort((a, b) => {
    const rawA = (a[sort.columnKey] ?? '').trim();
    const rawB = (b[sort.columnKey] ?? '').trim();

    if (!rawA && !rawB) return 0;
    if (!rawA) return 1;
    if (!rawB) return -1;

    if (role === 'metric') {
      const numA = parseNumericValue(rawA);
      const numB = parseNumericValue(rawB);
      if (numA !== null && numB !== null) {
        return (numA - numB) * dir;
      }
    }

    if (role === 'date') {
      const tsA = parseDateTimestamp(rawA);
      const tsB = parseDateTimestamp(rawB);
      if (tsA !== null && tsB !== null) {
        return (tsA - tsB) * dir;
      }
    }

    return rawA.localeCompare(rawB, undefined, { numeric: true, sensitivity: 'base' }) * dir;
  });

  return copy;
}

export function aggregateValues(values: number[], aggregation: AggregationType, rowCount: number): number {
  if (aggregation === 'count') return rowCount;
  if (values.length === 0) return 0;
  if (aggregation === 'sum') {
    let total = 0;
    for (let i = 0; i < values.length; i++) total += values[i];
    return total;
  }
  if (aggregation === 'avg') {
    let total = 0;
    for (let i = 0; i < values.length; i++) total += values[i];
    return total / values.length;
  }
  if (aggregation === 'min') {
    let m = values[0];
    for (let i = 1; i < values.length; i++) if (values[i] < m) m = values[i];
    return m;
  }
  let m = values[0];
  for (let i = 1; i < values.length; i++) if (values[i] > m) m = values[i];
  return m;
}

export function computeKpis(
  allRows: CsvRow[],
  filteredRows: CsvRow[],
  mappings: ColumnMapping[],
  preferredKpiKeys?: string[]
): KpiCardData[] {
  const activeMappings = mappings.filter((m) => m.role !== 'ignore');
  const allMetricMappings = activeMappings.filter((m) => m.role === 'metric');
  const metricMappings =
    preferredKpiKeys && preferredKpiKeys.length > 0
      ? preferredKpiKeys
          .map((key) => allMetricMappings.find((m) => m.sourceKey === key))
          .filter((m): m is ColumnMapping => Boolean(m))
      : allMetricMappings;
  const categoryMappings = activeMappings.filter((m) => m.role === 'category');

  const totalCount = allRows.length;
  const filteredCount = filteredRows.length;
  const sharePct = totalCount > 0 ? ((filteredCount / totalCount) * 100).toFixed(1) : '0.0';

  const cards: KpiCardData[] = [
    {
      id: '__records__',
      title: 'Matching Records',
      value: filteredCount,
      format: 'number',
      subtitle:
        filteredCount === totalCount
          ? 'Showing full uploaded dataset'
          : `Filtered from ${totalCount.toLocaleString()} total rows`,
      secondaryLabel: 'Dataset Share',
      secondaryValue: `${sharePct}%`,
      badgeText: filteredCount === totalCount ? 'All rows' : 'Filtered',
    },
  ];

  for (const metric of metricMappings.slice(0, 3)) {
    const filteredNums: number[] = [];
    for (let i = 0; i < filteredRows.length; i++) {
      const n = parseNumericValue(filteredRows[i]?.[metric.sourceKey]);
      if (n !== null) filteredNums.push(n);
    }

    const allNums: number[] = [];
    if (filteredRows.length !== allRows.length) {
      for (let i = 0; i < allRows.length; i++) {
        const n = parseNumericValue(allRows[i]?.[metric.sourceKey]);
        if (n !== null) allNums.push(n);
      }
    }

    const primaryVal = aggregateValues(filteredNums, metric.aggregation, filteredRows.length);
    const avgVal =
      filteredNums.length > 0
        ? filteredNums.reduce((acc, v) => acc + v, 0) / filteredNums.length
        : 0;

    let secondaryLabel = 'Mean / Row';
    let secondaryValue =
      metric.format === 'currency'
        ? `$${avgVal.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
        : metric.format === 'percent'
          ? `${(Math.abs(avgVal) > 0 && Math.abs(avgVal) < 1 ? avgVal * 100 : avgVal).toFixed(1)}%`
          : avgVal.toLocaleString('en-US', { maximumFractionDigits: 2 });

    if (allNums.length > 0 && metric.aggregation === 'sum') {
      const totalAll = aggregateValues(allNums, 'sum', allRows.length);
      if (totalAll !== 0) {
        secondaryLabel = 'Share of Total';
        secondaryValue = `${((primaryVal / totalAll) * 100).toFixed(1)}%`;
      }
    }

    const aggLabelMap: Record<AggregationType, string> = {
      sum: 'Total',
      avg: 'Average',
      min: 'Minimum',
      max: 'Maximum',
      count: 'Count',
    };

    cards.push({
      id: metric.sourceKey,
      title: `${aggLabelMap[metric.aggregation]} ${metric.label}`,
      value: primaryVal,
      format: metric.format,
      subtitle: `${filteredNums.length.toLocaleString()} numeric values`,
      secondaryLabel,
      secondaryValue,
      badgeText: metric.aggregation.toUpperCase(),
    });
  }

  // Fill remaining slots with category diversity cards if < 3 metrics mapped
  for (const cat of categoryMappings) {
    if (cards.length >= 4) break;
    const freq = new Map<string, number>();
    for (let i = 0; i < filteredRows.length; i++) {
      const val = (filteredRows[i]?.[cat.sourceKey] ?? '').trim() || '(Empty)';
      freq.set(val, (freq.get(val) ?? 0) + 1);
    }
    let topName = '—';
    let topCount = 0;
    for (const [name, count] of freq.entries()) {
      if (count > topCount) {
        topCount = count;
        topName = name;
      }
    }
    cards.push({
      id: `cat-${cat.sourceKey}`,
      title: `Unique ${cat.label}`,
      value: freq.size,
      format: 'number',
      subtitle: `Top: ${topName}`,
      secondaryLabel: 'Top Share',
      secondaryValue:
        filteredCount > 0 ? `${((topCount / filteredCount) * 100).toFixed(1)}%` : '0%',
      badgeText: 'CATEGORY',
    });
  }

  return cards.slice(0, 4);
}

export function aggregateBarData(
  rows: CsvRow[],
  config: BarChartConfig
): CategoryAggregatePoint[] {
  if (!config.categoryKey) return [];

  const buckets = new Map<string, { values: number[]; count: number }>();
  const isCount = config.metricKey === '__count__' || config.aggregation === 'count';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = (row[config.categoryKey] ?? '').trim() || '(Empty)';
    let bucket = buckets.get(name);
    if (!bucket) {
      bucket = { values: [], count: 0 };
      buckets.set(name, bucket);
    }
    bucket.count++;
    if (!isCount) {
      const num = parseNumericValue(row[config.metricKey]);
      if (num !== null) bucket.values.push(num);
    }
  }

  const points: CategoryAggregatePoint[] = [];
  for (const [name, bucket] of buckets.entries()) {
    points.push({
      name,
      count: bucket.count,
      value: isCount ? bucket.count : aggregateValues(bucket.values, config.aggregation, bucket.count),
    });
  }

  points.sort((a, b) => b.value - a.value);
  return points.slice(0, config.limit);
}

export function toDateBucket(
  ts: number,
  granularity: TimeGranularity
): { key: string; label: string; sortTs: number } {
  const date = new Date(ts);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();

  if (granularity === 'month') {
    const sortTs = Date.UTC(year, month, 1);
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(sortTs));
    return { key, label, sortTs };
  }

  if (granularity === 'week') {
    const dayOfWeek = date.getUTCDay(); // 0=Sun..6=Sat
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = new Date(Date.UTC(year, month, day + mondayOffset));
    const sortTs = weekStart.getTime();
    const key = weekStart.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(weekStart);
    return { key, label, sortTs };
  }

  const dayStart = new Date(Date.UTC(year, month, day));
  const sortTs = dayStart.getTime();
  const key = dayStart.toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dayStart);
  return { key, label, sortTs };
}

export function aggregateLineData(
  rows: CsvRow[],
  config: LineChartConfig
): TimeSeriesPoint[] {
  if (!config.dateKey) return [];

  const buckets = new Map<
    string,
    { label: string; sortTs: number; values: number[]; count: number }
  >();
  const isCount = config.metricKey === '__count__' || config.aggregation === 'count';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const ts = parseDateTimestamp(row[config.dateKey]);
    if (ts === null) continue;

    const bucketInfo = toDateBucket(ts, config.granularity);
    let bucket = buckets.get(bucketInfo.key);
    if (!bucket) {
      bucket = {
        label: bucketInfo.label,
        sortTs: bucketInfo.sortTs,
        values: [],
        count: 0,
      };
      buckets.set(bucketInfo.key, bucket);
    }
    bucket.count++;
    if (!isCount) {
      const num = parseNumericValue(row[config.metricKey]);
      if (num !== null) bucket.values.push(num);
    }
  }

  const points: TimeSeriesPoint[] = [];
  for (const [bucketKey, bucket] of buckets.entries()) {
    points.push({
      bucketKey,
      label: bucket.label,
      sortTs: bucket.sortTs,
      count: bucket.count,
      value: isCount ? bucket.count : aggregateValues(bucket.values, config.aggregation, bucket.count),
    });
  }

  points.sort((a, b) => a.sortTs - b.sortTs);
  return points;
}

export function aggregateDonutData(
  rows: CsvRow[],
  config: DonutChartConfig
): DonutSlicePoint[] {
  if (!config.categoryKey) return [];

  const buckets = new Map<string, { values: number[]; count: number }>();
  const isCount = config.metricKey === '__count__' || config.aggregation === 'count';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = (row[config.categoryKey] ?? '').trim() || '(Empty)';
    let bucket = buckets.get(name);
    if (!bucket) {
      bucket = { values: [], count: 0 };
      buckets.set(name, bucket);
    }
    bucket.count++;
    if (!isCount) {
      const num = parseNumericValue(row[config.metricKey]);
      if (num !== null) bucket.values.push(Math.max(0, num));
    }
  }

  const rawPoints = Array.from(buckets.entries()).map(([name, bucket]) => ({
    name,
    count: bucket.count,
    value: isCount ? bucket.count : aggregateValues(bucket.values, config.aggregation, bucket.count),
  }));

  rawPoints.sort((a, b) => b.value - a.value);

  let finalPoints = rawPoints;
  if (rawPoints.length > config.maxSlices) {
    const head = rawPoints.slice(0, config.maxSlices - 1);
    const tail = rawPoints.slice(config.maxSlices - 1);
    const otherValue = tail.reduce((acc, p) => acc + p.value, 0);
    const otherCount = tail.reduce((acc, p) => acc + p.count, 0);
    finalPoints = [...head, { name: 'Other', value: otherValue, count: otherCount }];
  }

  const total = finalPoints.reduce((acc, p) => acc + p.value, 0);
  return finalPoints.map((p) => ({
    ...p,
    percent: total > 0 ? (p.value / total) * 100 : 0,
  }));
}

export function extractDistinctCategoryValues(
  rows: CsvRow[],
  columnKey: string,
  limit = 100
): Array<{ value: string; count: number }> {
  const counts = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const val = (rows[i]?.[columnKey] ?? '').trim() || '(Empty)';
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function extractDateBounds(
  rows: CsvRow[],
  dateColumnKey: string
): { minDate?: string; maxDate?: string } {
  let minTs = Infinity;
  let maxTs = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    const ts = parseDateTimestamp(rows[i]?.[dateColumnKey]);
    if (ts === null) continue;
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
  }
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return {};
  return {
    minDate: new Date(minTs).toISOString().slice(0, 10),
    maxDate: new Date(maxTs).toISOString().slice(0, 10),
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeFilteredCsv(rows: CsvRow[], mappings: ColumnMapping[]): string {
  const exportCols = mappings.filter((m) => m.role !== 'ignore' && m.visibleInTable);
  const cols = exportCols.length > 0 ? exportCols : mappings.filter((m) => m.role !== 'ignore');

  const headerLine = cols.map((c) => escapeCsvCell(c.label || c.sourceKey)).join(',');
  const lines = [headerLine];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const line = cols.map((c) => escapeCsvCell(row[c.sourceKey] ?? '')).join(',');
    lines.push(line);
  }

  return lines.join('\r\n');
}
