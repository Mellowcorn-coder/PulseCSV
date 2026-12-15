import { describe, expect, it } from 'vitest';
import { inferColumnMappings } from '../csvInference';
import {
  aggregateBarData,
  aggregateDonutData,
  aggregateLineData,
  computeKpis,
  filterRows,
  serializeFilteredCsv,
  sortRows,
} from '../queryEngine';
import type { FilterState } from '@/types/dataset';

const headers = ['id', 'date', 'category', 'amount'];
const rows = [
  { id: '1', date: '2026-01-05', category: 'Cloud', amount: '$100' },
  { id: '2', date: '2026-01-20', category: 'AI', amount: '$300' },
  { id: '3', date: '2026-02-11', category: 'Cloud', amount: '$200' },
  { id: '4', date: '2026-02-18', category: 'Security', amount: '$50' },
];
const mappings = inferColumnMappings(headers, rows);

const emptyFilters: FilterState = {
  search: '',
  categories: {},
  dateRange: {},
  metricRanges: {},
  crossFilter: null,
};

describe('queryEngine', () => {
  it('filters by search, category multi-select, date range, metric range, and cross-filter', () => {
    expect(
      filterRows(rows, mappings, { ...emptyFilters, search: 'security' }).map((r) => r.id)
    ).toEqual(['4']);

    expect(
      filterRows(rows, mappings, {
        ...emptyFilters,
        categories: { category: ['Cloud', 'AI'] },
      }).map((r) => r.id)
    ).toEqual(['1', '2', '3']);

    expect(
      filterRows(rows, mappings, {
        ...emptyFilters,
        dateRange: { start: '2026-02-01', end: '2026-02-28' },
      }).map((r) => r.id)
    ).toEqual(['3', '4']);

    expect(
      filterRows(rows, mappings, {
        ...emptyFilters,
        metricRanges: { amount: { min: 150 } },
      }).map((r) => r.id)
    ).toEqual(['2', '3']);

    expect(
      filterRows(rows, mappings, {
        ...emptyFilters,
        crossFilter: { columnKey: 'category', value: 'Cloud', source: 'bar' },
      }).map((r) => r.id)
    ).toEqual(['1', '3']);
  });

  it('sorts numerically on metric columns and chronologically on date columns', () => {
    const byAmountDesc = sortRows(rows, { columnKey: 'amount', direction: 'desc' }, mappings);
    expect(byAmountDesc.map((r) => r.id)).toEqual(['2', '3', '1', '4']);

    const byDateAsc = sortRows(byAmountDesc, { columnKey: 'date', direction: 'asc' }, mappings);
    expect(byDateAsc.map((r) => r.id)).toEqual(['1', '2', '3', '4']);
  });

  it('computes dynamic KPIs and Bar, Line, Donut aggregations', () => {
    const kpis = computeKpis(rows, rows, mappings);
    expect(kpis[0].value).toBe(4);
    expect(kpis[1].value).toBe(650);

    const bar = aggregateBarData(rows, {
      categoryKey: 'category',
      metricKey: 'amount',
      aggregation: 'sum',
      limit: 5,
    });
    expect(bar[0]).toEqual({ name: 'Cloud', value: 300, count: 2 });
    expect(bar[1]).toEqual({ name: 'AI', value: 300, count: 1 });

    const line = aggregateLineData(rows, {
      dateKey: 'date',
      metricKey: 'amount',
      aggregation: 'sum',
      granularity: 'month',
    });
    expect(line).toHaveLength(2);
    expect(line[0].value).toBe(400);
    expect(line[1].value).toBe(250);

    const donut = aggregateDonutData(rows, {
      categoryKey: 'category',
      metricKey: 'amount',
      aggregation: 'sum',
      maxSlices: 5,
    });
    expect(donut).toHaveLength(3);
  });

  it('serializes filtered rows using mapped labels and proper CSV escaping', () => {
    const csv = serializeFilteredCsv([rows[0]], mappings);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Id,Date,Category,Amount');
    expect(lines[1]).toBe('1,2026-01-05,Cloud,$100');
  });
});
