import { parseDateTimestamp, parseNumericValue } from './csvInference';
import type { CleaningActionType, ColumnMapping, CsvRow } from '@/types/dataset';

export type QualityIssueCategory =
  | 'missing_values'
  | 'duplicate_records'
  | 'invalid_dates'
  | 'inconsistent_types'
  | 'invalid_numeric'
  | 'potential_outliers'
  | 'empty_column';

export type QualitySeverity = 'high' | 'medium' | 'low';

export interface SuggestedFix {
  actionType: CleaningActionType;
  label: string;
  description: string;
  columnKey?: string;
  strategy?: 'median' | 'mean' | 'zero' | 'unknown';
}

export interface DataQualityIssue {
  id: string;
  category: QualityIssueCategory;
  severity: QualitySeverity;
  title: string;
  columnKey?: string;
  columnLabel?: string;
  affectedCount: number;
  affectedPercent: number;
  explanation: string;
  samples: string[];
  suggestedFixes: SuggestedFix[];
}

export interface DataQualityReport {
  healthScore: number;
  totalIssues: number;
  affectedColumnsCount: number;
  affectedRecordsEstimate: number;
  rowCount: number;
  columnCount: number;
  issues: DataQualityIssue[];
}

export function buildRowSignature(headers: string[], row: CsvRow): string {
  return headers.map((h) => (row[h] ?? '').trim()).join('\u001f');
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function analyzeDataQuality(
  headers: string[],
  rows: CsvRow[],
  mappings: ColumnMapping[]
): DataQualityReport {
  const issues: DataQualityIssue[] = [];
  const rowCount = rows.length;
  const affectedColumns = new Set<string>();
  const affectedRowIndices = new Set<number>();

  if (rowCount === 0 || headers.length === 0) {
    return {
      healthScore: 100,
      totalIssues: 0,
      affectedColumnsCount: 0,
      affectedRecordsEstimate: 0,
      rowCount,
      columnCount: headers.length,
      issues: [],
    };
  }

  const mappingByKey = new Map(mappings.map((m) => [m.sourceKey, m]));

  // 1. Duplicate records detection
  const seenSignatures = new Map<string, number>();
  const duplicateRows: number[] = [];
  for (let i = 0; i < rowCount; i++) {
    const sig = buildRowSignature(headers, rows[i]);
    if (seenSignatures.has(sig)) {
      duplicateRows.push(i);
      affectedRowIndices.add(i);
    } else {
      seenSignatures.set(sig, i);
    }
  }

  if (duplicateRows.length > 0) {
    const pct = (duplicateRows.length / rowCount) * 100;
    issues.push({
      id: 'duplicate-records',
      category: 'duplicate_records',
      severity: pct >= 5 ? 'high' : 'medium',
      title: `${duplicateRows.length.toLocaleString()} duplicate record${duplicateRows.length === 1 ? '' : 's'} detected`,
      affectedCount: duplicateRows.length,
      affectedPercent: pct,
      explanation: `Found ${duplicateRows.length.toLocaleString()} exact duplicate rows across all columns (${pct.toFixed(1)}% of rows). Duplicate rows inflate sums and record counts.`,
      samples: duplicateRows.slice(0, 5).map((idx) => `Row #${idx + 1}`),
      suggestedFixes: [
        {
          actionType: 'remove_duplicates',
          label: 'Remove Duplicate Rows',
          description: `Keep the first occurrence of each record and remove ${duplicateRows.length.toLocaleString()} duplicates.`,
        },
      ],
    });
  }

  // 2. Column-level checks
  for (const colKey of headers) {
    const mapping = mappingByKey.get(colKey);
    if (mapping?.role === 'ignore') continue;
    const colLabel = mapping?.label || colKey;

    let emptyCount = 0;
    let nonEmptyCount = 0;
    const invalidDateSamples: string[] = [];
    let invalidDateCount = 0;
    const invalidNumSamples: string[] = [];
    let invalidNumCount = 0;
    const numericValues: number[] = [];
    let dateHits = 0;
    let textOnlyHits = 0;
    const missingRowSamples: string[] = [];

    for (let i = 0; i < rowCount; i++) {
      const raw = rows[i]?.[colKey] ?? '';
      const trimmed = raw.trim();
      if (!trimmed) {
        emptyCount++;
        affectedRowIndices.add(i);
        if (missingRowSamples.length < 5) missingRowSamples.push(`Row #${i + 1}`);
        continue;
      }

      nonEmptyCount++;
      const numVal = parseNumericValue(trimmed);
      const dateVal = numVal === null ? parseDateTimestamp(trimmed) : null;

      if (numVal !== null) numericValues.push(numVal);
      if (dateVal !== null) dateHits++;
      if (numVal === null && dateVal === null) textOnlyHits++;

      if (mapping?.role === 'date' && dateVal === null) {
        invalidDateCount++;
        affectedRowIndices.add(i);
        if (invalidDateSamples.length < 5) {
          invalidDateSamples.push(`Row #${i + 1}: "${trimmed}"`);
        }
      }

      if (mapping?.role === 'metric' && numVal === null) {
        invalidNumCount++;
        affectedRowIndices.add(i);
        if (invalidNumSamples.length < 5) {
          invalidNumSamples.push(`Row #${i + 1}: "${trimmed}"`);
        }
      }
    }

    // 2a. Empty column
    if (emptyCount === rowCount) {
      affectedColumns.add(colKey);
      issues.push({
        id: `empty-col-${colKey}`,
        category: 'empty_column',
        severity: 'medium',
        title: `Empty column: ${colLabel}`,
        columnKey: colKey,
        columnLabel: colLabel,
        affectedCount: rowCount,
        affectedPercent: 100,
        explanation: `Every cell in "${colLabel}" is blank across all ${rowCount.toLocaleString()} rows.`,
        samples: ['100% empty'],
        suggestedFixes: [
          {
            actionType: 'drop_empty_columns',
            label: 'Remove Empty Columns',
            description: 'Drop columns that contain zero non-empty values.',
            columnKey: colKey,
          },
        ],
      });
      continue;
    }

    // 2b. Missing values
    if (emptyCount > 0) {
      affectedColumns.add(colKey);
      const pct = (emptyCount / rowCount) * 100;
      const fixes: SuggestedFix[] = [];
      if (mapping?.role === 'metric') {
        fixes.push({
          actionType: 'impute_numeric',
          label: 'Fill with Median',
          description: `Replace missing values in "${colLabel}" with the column median.`,
          columnKey: colKey,
          strategy: 'median',
        });
        fixes.push({
          actionType: 'impute_numeric',
          label: 'Fill with 0',
          description: `Replace missing values in "${colLabel}" with 0.`,
          columnKey: colKey,
          strategy: 'zero',
        });
      } else {
        fixes.push({
          actionType: 'fill_missing_category',
          label: 'Fill with "Unknown"',
          description: `Populate blank values in "${colLabel}" with "Unknown".`,
          columnKey: colKey,
          strategy: 'unknown',
        });
      }

      issues.push({
        id: `missing-${colKey}`,
        category: 'missing_values',
        severity: pct >= 15 ? 'high' : pct >= 3 ? 'medium' : 'low',
        title: `Missing values in ${colLabel}`,
        columnKey: colKey,
        columnLabel: colLabel,
        affectedCount: emptyCount,
        affectedPercent: pct,
        explanation: `${emptyCount.toLocaleString()} of ${rowCount.toLocaleString()} rows (${pct.toFixed(1)}%) are blank in "${colLabel}".`,
        samples: missingRowSamples,
        suggestedFixes: fixes,
      });
    }

    // 2c. Invalid dates
    if (invalidDateCount > 0) {
      affectedColumns.add(colKey);
      const pct = (invalidDateCount / rowCount) * 100;
      issues.push({
        id: `invalid-date-${colKey}`,
        category: 'invalid_dates',
        severity: 'high',
        title: `Invalid dates in ${colLabel}`,
        columnKey: colKey,
        columnLabel: colLabel,
        affectedCount: invalidDateCount,
        affectedPercent: pct,
        explanation: `${invalidDateCount.toLocaleString()} non-empty values in date column "${colLabel}" could not be parsed as valid calendar dates.`,
        samples: invalidDateSamples,
        suggestedFixes: [
          {
            actionType: 'normalize_dates',
            label: 'Standardize Valid Dates (ISO)',
            description: `Normalize parseable dates in "${colLabel}" to YYYY-MM-DD and clear invalid strings.`,
            columnKey: colKey,
          },
          {
            actionType: 'drop_invalid_rows',
            label: 'Remove Rows with Invalid Dates',
            description: `Drop ${invalidDateCount.toLocaleString()} rows where "${colLabel}" is not a valid date.`,
            columnKey: colKey,
          },
        ],
      });
    }

    // 2d. Invalid numeric values
    if (invalidNumCount > 0) {
      affectedColumns.add(colKey);
      const pct = (invalidNumCount / rowCount) * 100;
      issues.push({
        id: `invalid-num-${colKey}`,
        category: 'invalid_numeric',
        severity: 'high',
        title: `Invalid numeric values in ${colLabel}`,
        columnKey: colKey,
        columnLabel: colLabel,
        affectedCount: invalidNumCount,
        affectedPercent: pct,
        explanation: `${invalidNumCount.toLocaleString()} non-empty values in metric column "${colLabel}" are not valid numbers (excluded from sums & averages).`,
        samples: invalidNumSamples,
        suggestedFixes: [
          {
            actionType: 'clean_numeric',
            label: 'Clean & Coerce Numerics',
            description: `Normalize valid numbers and clear malformed tokens in "${colLabel}".`,
            columnKey: colKey,
          },
          {
            actionType: 'impute_numeric',
            label: 'Replace Invalid with Median',
            description: `Replace malformed values in "${colLabel}" with the valid median.`,
            columnKey: colKey,
            strategy: 'median',
          },
        ],
      });
    }

    // 2e. Inconsistent data types (for non-metric, non-date columns with significant mixed types)
    if (
      mapping &&
      mapping.role !== 'metric' &&
      mapping.role !== 'date' &&
      nonEmptyCount >= 5
    ) {
      const numShare = numericValues.length / nonEmptyCount;
      const dateShare = dateHits / nonEmptyCount;
      const textShare = textOnlyHits / nonEmptyCount;

      const mixedNumAndText = numShare >= 0.15 && numShare <= 0.85 && textShare >= 0.15;
      const mixedDateAndOther = dateShare >= 0.15 && dateShare <= 0.85;

      if (mixedNumAndText || mixedDateAndOther) {
        affectedColumns.add(colKey);
        const minorityCount = mixedNumAndText
          ? Math.min(numericValues.length, textOnlyHits)
          : Math.min(dateHits, nonEmptyCount - dateHits);
        const pct = (minorityCount / nonEmptyCount) * 100;
        issues.push({
          id: `mixed-type-${colKey}`,
          category: 'inconsistent_types',
          severity: 'medium',
          title: `Inconsistent data types in ${colLabel}`,
          columnKey: colKey,
          columnLabel: colLabel,
          affectedCount: minorityCount,
          affectedPercent: pct,
          explanation: mixedNumAndText
            ? `"${colLabel}" mixes ${(numShare * 100).toFixed(0)}% numeric values with ${(textShare * 100).toFixed(0)}% text values.`
            : `"${colLabel}" mixes ${(dateShare * 100).toFixed(0)}% date strings with ${((1 - dateShare) * 100).toFixed(0)}% non-date values.`,
          samples: mapping.samples,
          suggestedFixes: [
            {
              actionType: 'trim_whitespace',
              label: 'Trim Whitespace Across Cells',
              description: `Normalize extra spacing in "${colLabel}" before re-evaluating types.`,
              columnKey: colKey,
            },
          ],
        });
      }
    }

    // 2f. Potential outliers (IQR method on metric columns with >= 8 numeric rows)
    if (mapping?.role === 'metric' && numericValues.length >= 8) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;

      if (iqr > 0) {
        const lowerFence = q1 - 1.5 * iqr;
        const upperFence = q3 + 1.5 * iqr;
        const outlierVals: number[] = [];
        for (const v of numericValues) {
          if (v < lowerFence || v > upperFence) {
            outlierVals.push(v);
          }
        }
        if (outlierVals.length > 0 && outlierVals.length < numericValues.length * 0.25) {
          affectedColumns.add(colKey);
          const pct = (outlierVals.length / numericValues.length) * 100;
          const extremeSamples = [...outlierVals]
            .sort((a, b) => Math.abs(b) - Math.abs(a))
            .slice(0, 4)
            .map((v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
          issues.push({
            id: `outliers-${colKey}`,
            category: 'potential_outliers',
            severity: pct >= 5 ? 'medium' : 'low',
            title: `Potential outliers in ${colLabel}`,
            columnKey: colKey,
            columnLabel: colLabel,
            affectedCount: outlierVals.length,
            affectedPercent: pct,
            explanation: `${outlierVals.length.toLocaleString()} values in "${colLabel}" fall outside the 1.5×IQR fence (${lowerFence.toLocaleString('en-US', { maximumFractionDigits: 2 })} to ${upperFence.toLocaleString('en-US', { maximumFractionDigits: 2 })}).`,
            samples: extremeSamples,
            suggestedFixes: [],
          });
        }
      }
    }
  }

  // Sort by severity then affectedCount
  const sevRank: Record<QualitySeverity, number> = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => {
    const diff = sevRank[a.severity] - sevRank[b.severity];
    return diff !== 0 ? diff : b.affectedCount - a.affectedCount;
  });

  // Weighted health score (0-100)
  let penalty = 0;
  for (const issue of issues) {
    const weight = issue.severity === 'high' ? 14 : issue.severity === 'medium' ? 7 : 3;
    penalty += Math.min(weight, weight * Math.max(0.35, issue.affectedPercent / 25));
  }
  const healthScore = Math.max(0, Math.round(100 - penalty));

  return {
    healthScore,
    totalIssues: issues.length,
    affectedColumnsCount: affectedColumns.size,
    affectedRecordsEstimate: affectedRowIndices.size,
    rowCount,
    columnCount: headers.length,
    issues,
  };
}
