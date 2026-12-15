import {
  inferColumnMappings,
  parseDateTimestamp,
  parseNumericValue,
} from './csvInference';
import { buildRowSignature } from './dataQuality';
import type {
  CleaningActionType,
  CleaningHistoryEntry,
  ColumnMapping,
  CsvRow,
  DatasetRecord,
} from '@/types/dataset';

export interface CleaningOperation {
  type: CleaningActionType;
  columnKey?: string;
  strategy?: 'median' | 'mean' | 'zero' | 'unknown';
}

export interface CleaningPreviewDiff {
  rowNumber: number;
  column: string;
  before: string;
  after: string;
}

export interface CleaningPreviewResult {
  summary: string;
  affectedRows: number;
  removedRows: number;
  removedColumns: string[];
  sampleDiffs: CleaningPreviewDiff[];
}

function mergeMappingPreferences(
  inferred: ColumnMapping[],
  previous: ColumnMapping[]
): ColumnMapping[] {
  const prevByKey = new Map(previous.map((m) => [m.sourceKey, m]));
  return inferred.map((next) => {
    const old = prevByKey.get(next.sourceKey);
    if (!old) return next;
    return {
      ...next,
      label: old.label,
      role: old.role,
      format: old.format,
      aggregation: old.aggregation,
      visibleInTable: old.visibleInTable,
    };
  });
}

function formatComputedNumeric(value: number, mapping?: ColumnMapping): string {
  if (mapping?.format === 'currency') {
    return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  if (mapping?.format === 'percent') {
    return `${value.toFixed(1)}%`;
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function computeImputeValue(
  rows: CsvRow[],
  columnKey: string,
  strategy: 'median' | 'mean' | 'zero'
): number {
  if (strategy === 'zero') return 0;
  const nums: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const val = parseNumericValue(rows[i]?.[columnKey]);
    if (val !== null) nums.push(val);
  }
  if (nums.length === 0) return 0;
  if (strategy === 'mean') {
    return nums.reduce((acc, v) => acc + v, 0) / nums.length;
  }
  nums.sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
}

function executeCleaning(
  dataset: DatasetRecord,
  op: CleaningOperation
): {
  nextHeaders: string[];
  nextRows: CsvRow[];
  summary: string;
  affectedRows: number;
  removedRows: number;
  removedColumns: string[];
  sampleDiffs: CleaningPreviewDiff[];
} {
  const { headers, rows, mappings } = dataset;
  const mappingByKey = new Map(mappings.map((m) => [m.sourceKey, m]));
  const sampleDiffs: CleaningPreviewDiff[] = [];

  if (op.type === 'remove_duplicates') {
    const seen = new Set<string>();
    const nextRows: CsvRow[] = [];
    let removedRows = 0;

    for (let i = 0; i < rows.length; i++) {
      const sig = buildRowSignature(headers, rows[i]);
      if (seen.has(sig)) {
        removedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: i + 1,
            column: headers[0] ?? 'Row',
            before: rows[i][headers[0]] ?? '(duplicate row)',
            after: '[Removed duplicate]',
          });
        }
      } else {
        seen.add(sig);
        nextRows.push(rows[i]);
      }
    }

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Removed ${removedRows.toLocaleString()} duplicate row${removedRows === 1 ? '' : 's'}`,
      affectedRows: removedRows,
      removedRows,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'drop_empty_columns') {
    const emptyCols = headers.filter((colKey) =>
      rows.every((r) => !(r[colKey] ?? '').trim())
    );
    const emptySet = new Set(emptyCols);
    const nextHeaders = headers.filter((h) => !emptySet.has(h));
    const nextRows = rows.map((r) => {
      const copy: CsvRow = {};
      for (const h of nextHeaders) copy[h] = r[h] ?? '';
      return copy;
    });

    for (const col of emptyCols.slice(0, 5)) {
      sampleDiffs.push({
        rowNumber: 1,
        column: col,
        before: '(100% empty column)',
        after: '[Column removed]',
      });
    }

    return {
      nextHeaders,
      nextRows,
      summary: `Removed ${emptyCols.length} empty column${emptyCols.length === 1 ? '' : 's'}`,
      affectedRows: emptyCols.length > 0 ? rows.length : 0,
      removedRows: 0,
      removedColumns: emptyCols,
      sampleDiffs,
    };
  }

  if (op.type === 'trim_whitespace') {
    const targetCols = op.columnKey ? [op.columnKey] : headers;
    let affectedRows = 0;
    const nextRows = rows.map((row, idx) => {
      let rowChanged = false;
      const copy = { ...row };
      for (const col of targetCols) {
        const raw = row[col] ?? '';
        const cleaned = raw.trim().replace(/\s+/g, ' ');
        if (cleaned !== raw) {
          copy[col] = cleaned;
          rowChanged = true;
          if (sampleDiffs.length < 8) {
            sampleDiffs.push({
              rowNumber: idx + 1,
              column: col,
              before: raw,
              after: cleaned,
            });
          }
        }
      }
      if (rowChanged) affectedRows++;
      return copy;
    });

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Trimmed whitespace in ${affectedRows.toLocaleString()} row${affectedRows === 1 ? '' : 's'}`,
      affectedRows,
      removedRows: 0,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'impute_numeric' && op.columnKey) {
    const colKey = op.columnKey;
    const mapping = mappingByKey.get(colKey);
    const strategy = op.strategy === 'mean' || op.strategy === 'zero' ? op.strategy : 'median';
    const fillNumber = computeImputeValue(rows, colKey, strategy);
    const formattedFill = formatComputedNumeric(fillNumber, mapping);
    let affectedRows = 0;

    const nextRows = rows.map((row, idx) => {
      const raw = row[colKey] ?? '';
      if (parseNumericValue(raw) === null) {
        affectedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: idx + 1,
            column: colKey,
            before: raw || '(empty)',
            after: formattedFill,
          });
        }
        return { ...row, [colKey]: formattedFill };
      }
      return row;
    });

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Filled ${affectedRows.toLocaleString()} missing/invalid values in "${mapping?.label || colKey}" with ${strategy} (${formattedFill})`,
      affectedRows,
      removedRows: 0,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'fill_missing_category' && op.columnKey) {
    const colKey = op.columnKey;
    const mapping = mappingByKey.get(colKey);
    const fillText = 'Unknown';
    let affectedRows = 0;

    const nextRows = rows.map((row, idx) => {
      const raw = row[colKey] ?? '';
      if (!raw.trim()) {
        affectedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: idx + 1,
            column: colKey,
            before: '(empty)',
            after: fillText,
          });
        }
        return { ...row, [colKey]: fillText };
      }
      return row;
    });

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Filled ${affectedRows.toLocaleString()} blank cells in "${mapping?.label || colKey}" with "${fillText}"`,
      affectedRows,
      removedRows: 0,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'normalize_dates' && op.columnKey) {
    const colKey = op.columnKey;
    const mapping = mappingByKey.get(colKey);
    let affectedRows = 0;

    const nextRows = rows.map((row, idx) => {
      const raw = row[colKey] ?? '';
      const trimmed = raw.trim();
      if (!trimmed) return row;
      const ts = parseDateTimestamp(trimmed);
      const nextVal = ts !== null ? new Date(ts).toISOString().slice(0, 10) : '';
      if (nextVal !== raw) {
        affectedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: idx + 1,
            column: colKey,
            before: raw,
            after: nextVal || '(cleared invalid date)',
          });
        }
        return { ...row, [colKey]: nextVal };
      }
      return row;
    });

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Standardized dates in "${mapping?.label || colKey}" (${affectedRows.toLocaleString()} rows updated)`,
      affectedRows,
      removedRows: 0,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'clean_numeric' && op.columnKey) {
    const colKey = op.columnKey;
    const mapping = mappingByKey.get(colKey);
    let affectedRows = 0;

    const nextRows = rows.map((row, idx) => {
      const raw = row[colKey] ?? '';
      if (!raw.trim()) return row;
      const parsed = parseNumericValue(raw);
      if (parsed === null) {
        affectedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: idx + 1,
            column: colKey,
            before: raw,
            after: '(cleared invalid numeric)',
          });
        }
        return { ...row, [colKey]: '' };
      }
      return row;
    });

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Cleared ${affectedRows.toLocaleString()} invalid numeric tokens in "${mapping?.label || colKey}"`,
      affectedRows,
      removedRows: 0,
      removedColumns: [],
      sampleDiffs,
    };
  }

  if (op.type === 'drop_invalid_rows' && op.columnKey) {
    const colKey = op.columnKey;
    const mapping = mappingByKey.get(colKey);
    const nextRows: CsvRow[] = [];
    let removedRows = 0;

    for (let i = 0; i < rows.length; i++) {
      const raw = (rows[i]?.[colKey] ?? '').trim();
      const valid =
        mapping?.role === 'date'
          ? parseDateTimestamp(raw) !== null
          : mapping?.role === 'metric'
            ? parseNumericValue(raw) !== null
            : raw.length > 0;
      if (!valid) {
        removedRows++;
        if (sampleDiffs.length < 8) {
          sampleDiffs.push({
            rowNumber: i + 1,
            column: colKey,
            before: raw || '(empty)',
            after: '[Row removed]',
          });
        }
      } else {
        nextRows.push(rows[i]);
      }
    }

    return {
      nextHeaders: headers,
      nextRows,
      summary: `Removed ${removedRows.toLocaleString()} rows with invalid "${mapping?.label || colKey}"`,
      affectedRows: removedRows,
      removedRows,
      removedColumns: [],
      sampleDiffs,
    };
  }

  return {
    nextHeaders: headers,
    nextRows: rows,
    summary: 'No changes',
    affectedRows: 0,
    removedRows: 0,
    removedColumns: [],
    sampleDiffs: [],
  };
}

export function previewCleaningOperation(
  dataset: DatasetRecord,
  op: CleaningOperation
): CleaningPreviewResult {
  const result = executeCleaning(dataset, op);
  return {
    summary: result.summary,
    affectedRows: result.affectedRows,
    removedRows: result.removedRows,
    removedColumns: result.removedColumns,
    sampleDiffs: result.sampleDiffs,
  };
}

export function applyCleaningOperation(
  dataset: DatasetRecord,
  op: CleaningOperation
): DatasetRecord {
  const result = executeCleaning(dataset, op);
  if (result.affectedRows === 0 && result.removedColumns.length === 0) {
    return dataset;
  }

  const reInferred = inferColumnMappings(result.nextHeaders, result.nextRows);
  const nextMappings = mergeMappingPreferences(reInferred, dataset.mappings);

  const historyEntry: CleaningHistoryEntry = {
    id: crypto.randomUUID(),
    type: op.type,
    columnKey: op.columnKey,
    summary: result.summary,
    affectedRows: result.affectedRows,
    appliedAt: Date.now(),
    previousHeaders: dataset.headers,
    previousMappings: dataset.mappings,
    previousRows: dataset.rows,
  };

  return {
    ...dataset,
    headers: result.nextHeaders,
    mappings: nextMappings,
    rows: result.nextRows,
    rowCount: result.nextRows.length,
    updatedAt: Date.now(),
    originalHeaders: dataset.originalHeaders ?? dataset.headers,
    originalMappings: dataset.originalMappings ?? dataset.mappings,
    originalRows: dataset.originalRows ?? dataset.rows,
    cleaningHistory: [...(dataset.cleaningHistory ?? []), historyEntry],
  };
}

export function undoLastCleaning(dataset: DatasetRecord): DatasetRecord {
  const history = dataset.cleaningHistory ?? [];
  if (history.length === 0) return dataset;

  const last = history[history.length - 1];
  const remaining = history.slice(0, -1);

  return {
    ...dataset,
    headers: last.previousHeaders,
    mappings: last.previousMappings,
    rows: last.previousRows,
    rowCount: last.previousRows.length,
    updatedAt: Date.now(),
    cleaningHistory: remaining,
  };
}

export function revertToOriginalDataset(dataset: DatasetRecord): DatasetRecord {
  if (!dataset.originalRows || !dataset.originalHeaders || !dataset.originalMappings) {
    return dataset;
  }

  return {
    ...dataset,
    headers: dataset.originalHeaders,
    mappings: dataset.originalMappings,
    rows: dataset.originalRows,
    rowCount: dataset.originalRows.length,
    updatedAt: Date.now(),
    cleaningHistory: [],
  };
}
