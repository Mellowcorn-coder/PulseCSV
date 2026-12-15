import { describe, expect, it } from 'vitest';
import { inferColumnMappings, parseDateTimestamp } from '../csvInference';
import {
  applyCleaningOperation,
  previewCleaningOperation,
  revertToOriginalDataset,
  undoLastCleaning,
} from '../dataCleaner';
import { analyzeDataQuality } from '../dataQuality';
import type { DatasetRecord } from '@/types/dataset';

describe('strict calendar date validation', () => {
  it('rejects impossible calendar dates like 2026-02-30', () => {
    expect(parseDateTimestamp('2026-02-30')).toBeNull();
    expect(parseDateTimestamp('2026-04-31')).toBeNull();
    expect(parseDateTimestamp('2026-02-28')).toBe(Date.UTC(2026, 1, 28));
  });
});

describe('analyzeDataQuality & dataCleaner', () => {
  const headers = ['id', 'order_date', 'category', 'amount', 'mixed_col', 'empty_notes'];
  const rows = [
    { id: '1', order_date: '2026-01-05', category: 'Tech', amount: '$100', mixed_col: '10', empty_notes: '' },
    { id: '1', order_date: '2026-01-05', category: 'Tech', amount: '$100', mixed_col: '10', empty_notes: '' }, // duplicate
    { id: '2', order_date: '2026-02-30', category: 'Home', amount: '$110', mixed_col: 'abc', empty_notes: '' }, // invalid date
    { id: '3', order_date: '2026-01-12', category: '', amount: 'N/A', mixed_col: '20', empty_notes: '' }, // missing cat + invalid num
    { id: '4', order_date: '2026-01-15', category: 'Tech', amount: '$105', mixed_col: 'xyz', empty_notes: '' },
    { id: '5', order_date: '2026-01-18', category: 'Tech', amount: '$95', mixed_col: '30', empty_notes: '' },
    { id: '6', order_date: '2026-01-20', category: 'Tech', amount: '$102', mixed_col: '40', empty_notes: '' },
    { id: '7', order_date: '2026-01-22', category: 'Tech', amount: '$98', mixed_col: '50', empty_notes: '' },
    { id: '8', order_date: '2026-01-24', category: 'Tech', amount: '$104', mixed_col: 'text', empty_notes: '' },
    { id: '9', order_date: '2026-01-26', category: 'Tech', amount: '$9999', mixed_col: '60', empty_notes: '' }, // outlier
  ];
  const mappings = inferColumnMappings(headers, rows).map((m) =>
    m.sourceKey === 'mixed_col' ? { ...m, role: 'label' as const } : m
  );

  const baseDataset: DatasetRecord = {
    id: 'ds-quality-test',
    name: 'Quality Test',
    fileName: 'quality.csv',
    fileSize: 500,
    delimiter: ',',
    hasHeader: true,
    createdAt: 1,
    updatedAt: 1,
    rowCount: rows.length,
    headers,
    mappings,
    rows,
  };

  it('detects duplicates, missing values, invalid dates, invalid numerics, mixed types, empty columns, and outliers', () => {
    const report = analyzeDataQuality(headers, rows, mappings);
    const categories = new Set(report.issues.map((i) => i.category));

    expect(categories.has('duplicate_records')).toBe(true);
    expect(categories.has('empty_column')).toBe(true);
    expect(categories.has('missing_values')).toBe(true);
    expect(categories.has('invalid_dates')).toBe(true);
    expect(categories.has('invalid_numeric')).toBe(true);
    expect(categories.has('inconsistent_types')).toBe(true);
    expect(categories.has('potential_outliers')).toBe(true);
    expect(report.totalIssues).toBe(categories.size);
    expect(report.healthScore).toBeLessThan(100);
  });

  it('previews cleaning, applies changes non-destructively, and supports Undo and Revert to Original', () => {
    const dupPreview = previewCleaningOperation(baseDataset, { type: 'remove_duplicates' });
    expect(dupPreview.removedRows).toBe(1);
    expect(baseDataset.rows).toHaveLength(10); // untouched

    const afterDedup = applyCleaningOperation(baseDataset, { type: 'remove_duplicates' });
    expect(afterDedup.rows).toHaveLength(9);
    expect(afterDedup.originalRows).toHaveLength(10);
    expect(afterDedup.cleaningHistory).toHaveLength(1);

    const afterDropEmpty = applyCleaningOperation(afterDedup, { type: 'drop_empty_columns' });
    expect(afterDropEmpty.headers).not.toContain('empty_notes');
    expect(afterDropEmpty.cleaningHistory).toHaveLength(2);

    const undoneOnce = undoLastCleaning(afterDropEmpty);
    expect(undoneOnce.headers).toContain('empty_notes');
    expect(undoneOnce.rows).toHaveLength(9);
    expect(undoneOnce.cleaningHistory).toHaveLength(1);

    const reverted = revertToOriginalDataset(afterDropEmpty);
    expect(reverted.rows).toHaveLength(10);
    expect(reverted.headers).toEqual(headers);
    expect(reverted.cleaningHistory).toHaveLength(0);
  });
});
