import { describe, expect, it } from 'vitest';
import {
  buildDefaultChartConfigs,
  inferColumnMappings,
  parseDateTimestamp,
  parseNumericValue,
} from '../csvInference';

describe('parseNumericValue', () => {
  it('parses plain integers, decimals, currency, percentages, and accounting negatives', () => {
    expect(parseNumericValue('42')).toBe(42);
    expect(parseNumericValue('$1,250.75')).toBe(1250.75);
    expect(parseNumericValue('18.5%')).toBe(18.5);
    expect(parseNumericValue('($450.00)')).toBe(-450);
    expect(parseNumericValue('not-a-number')).toBeNull();
    expect(parseNumericValue('')).toBeNull();
  });
});

describe('parseDateTimestamp', () => {
  it('parses ISO and slash dates while rejecting plain numbers', () => {
    expect(parseDateTimestamp('2026-03-15')).toBe(Date.UTC(2026, 2, 15));
    expect(parseDateTimestamp('03/15/2026')).not.toBeNull();
    expect(parseDateTimestamp('2026')).toBeNull();
    expect(parseDateTimestamp('10401')).toBeNull();
  });
});

describe('inferColumnMappings', () => {
  it('detects date, currency metric, category, and ID label roles cleanly', () => {
    const headers = ['order_id', 'order_date', 'plan_tier', 'mrr_usd', 'discount_pct'];
    const rows = [
      {
        order_id: '1001',
        order_date: '2026-01-10',
        plan_tier: 'Enterprise',
        mrr_usd: '$1,200',
        discount_pct: '10%',
      },
      {
        order_id: '1002',
        order_date: '2026-01-14',
        plan_tier: 'Growth',
        mrr_usd: '$299',
        discount_pct: '0%',
      },
      {
        order_id: '1003',
        order_date: '2026-02-02',
        plan_tier: 'Enterprise',
        mrr_usd: '$1,450',
        discount_pct: '15%',
      },
    ];

    const mappings = inferColumnMappings(headers, rows);
    const byKey = Object.fromEntries(mappings.map((m) => [m.sourceKey, m]));

    expect(byKey.order_id.role).toBe('label');
    expect(byKey.order_date.role).toBe('date');
    expect(byKey.plan_tier.role).toBe('category');
    expect(byKey.mrr_usd.role).toBe('metric');
    expect(byKey.mrr_usd.format).toBe('currency');
    expect(byKey.discount_pct.role).toBe('metric');
    expect(byKey.discount_pct.format).toBe('percent');
    expect(byKey.discount_pct.aggregation).toBe('avg');

    const defaults = buildDefaultChartConfigs(mappings);
    expect(defaults.bar.categoryKey).toBe('plan_tier');
    expect(defaults.bar.metricKey).toBe('mrr_usd');
    expect(defaults.line.dateKey).toBe('order_date');
    expect(defaults.donut.categoryKey).toBe('plan_tier');
  });
});
