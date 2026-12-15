export type ColumnRole = 'date' | 'category' | 'metric' | 'label' | 'ignore';

export type ColumnFormat = 'text' | 'number' | 'currency' | 'percent' | 'date';

export type AggregationType = 'sum' | 'avg' | 'min' | 'max' | 'count';

export type DetectedType = 'number' | 'currency' | 'percent' | 'date' | 'category' | 'text';

export type TimeGranularity = 'day' | 'week' | 'month';

export interface ColumnMapping {
  /** Original CSV header name (or generated col_N if missing) */
  sourceKey: string;
  /** User-editable display label */
  label: string;
  /** Auto-detected underlying data type */
  detectedType: DetectedType;
  /** Assigned dashboard role */
  role: ColumnRole;
  /** Display & parsing format */
  format: ColumnFormat;
  /** Default aggregation when used as a metric */
  aggregation: AggregationType;
  /** Up to 3 non-empty sample values from the CSV */
  samples: string[];
  /** Distinct value count (capped or exact from scan) */
  uniqueCount: number;
  /** Missing/empty cell count */
  emptyCount: number;
  /** Whether the column is visible in the data table */
  visibleInTable: boolean;
}

export type CsvRow = Record<string, string>;

export type CleaningActionType =
  | 'remove_duplicates'
  | 'drop_empty_columns'
  | 'trim_whitespace'
  | 'impute_numeric'
  | 'fill_missing_category'
  | 'normalize_dates'
  | 'clean_numeric'
  | 'drop_invalid_rows';

export interface CleaningHistoryEntry {
  id: string;
  type: CleaningActionType;
  columnKey?: string;
  summary: string;
  affectedRows: number;
  appliedAt: number;
  /** Snapshot of headers & rows right before this step so Undo is exact and lossless */
  previousHeaders: string[];
  previousMappings: ColumnMapping[];
  previousRows: CsvRow[];
}

export interface PinnedChartWidget {
  id: string;
  title: string;
  subtitle?: string;
  chartType: 'bar' | 'line' | 'donut';
  categoryKey?: string;
  dateKey?: string;
  metricKey: string;
  aggregation: AggregationType;
  granularity?: TimeGranularity;
  limit?: number;
  createdAt: number;
}

export interface DatasetRecord {
  id: string;
  name: string;
  fileName: string;
  fileSize: number;
  delimiter: string;
  hasHeader: boolean;
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
  description?: string;
  rowCount: number;
  headers: string[];
  mappings: ColumnMapping[];
  rows: CsvRow[];
  /** Preserved immutable import snapshot (lazily populated when first cleaning is applied) */
  originalHeaders?: string[];
  originalMappings?: ColumnMapping[];
  originalRows?: CsvRow[];
  cleaningHistory?: CleaningHistoryEntry[];
  pinnedCharts?: PinnedChartWidget[];
  preferredKpiKeys?: string[];
}

export interface DatasetSummary {
  id: string;
  name: string;
  fileName: string;
  fileSize: number;
  rowCount: number;
  columnCount: number;
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
  description?: string;
  cleaningCount?: number;
}

export interface MetricRangeFilter {
  min?: number;
  max?: number;
}

export interface DateRangeFilter {
  start?: string; // YYYY-MM-DD
  end?: string;   // YYYY-MM-DD
}

export interface CrossFilter {
  columnKey: string;
  value: string;
  source: 'bar' | 'donut';
}

export interface FilterState {
  search: string;
  categories: Record<string, string[]>;
  dateRange: DateRangeFilter;
  dateColumnKey?: string;
  metricRanges: Record<string, MetricRangeFilter>;
  crossFilter: CrossFilter | null;
}

export interface SortConfig {
  columnKey: string;
  direction: 'asc' | 'desc';
}

export interface BarChartConfig {
  categoryKey: string;
  metricKey: string; // '__count__' or a mapped metric column
  aggregation: AggregationType;
  limit: number;
}

export interface LineChartConfig {
  dateKey: string;
  metricKey: string; // '__count__' or a mapped metric column
  aggregation: AggregationType;
  granularity: TimeGranularity;
}

export interface DonutChartConfig {
  categoryKey: string;
  metricKey: string; // '__count__' or a mapped metric column
  aggregation: AggregationType;
  maxSlices: number;
}

export interface DashboardViewConfigs {
  bar: BarChartConfig;
  line: LineChartConfig;
  donut: DonutChartConfig;
}
