import type {
  AggregationType,
  ColumnFormat,
  ColumnMapping,
  ColumnRole,
  CsvRow,
  DashboardViewConfigs,
  DetectedType,
} from '@/types/dataset';

const ID_NAME_PATTERN = /(^id$|_id$|id$|^uuid|^sku|^code$|^zip|^postal|^phone|^email|^url)/i;
const CURRENCY_SYMBOL_PATTERN = /^[\s]*[-+(]?[$€£¥₹]/;
const PERCENT_PATTERN = /^[\s]*[-+]?\d[\d,.]*%[\s]*$/;

export function parseNumericValue(raw: string | undefined): number | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle accounting negatives like ($1,234.50)
  const isParenNegative = trimmed.startsWith('(') && trimmed.endsWith(')');
  let cleaned = isParenNegative ? trimmed.slice(1, -1) : trimmed;

  cleaned = cleaned.replace(/[$€£¥₹,\s%]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '+' || cleaned === '.') return null;

  // Reject strings that contain non-numeric letters (except scientific notation e/E)
  if (!/^[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?$/.test(cleaned)) {
    return null;
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return isParenNegative ? -num : num;
}

function buildValidatedUtcDate(year: number, month: number, day: number): number | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ts;
}

export function parseDateTimestamp(raw: string | undefined): number | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 6) return null;

  // Reject pure numbers (e.g. "2024" or "10045") from being misclassified as dates
  if (/^[-+]?\d+(\.\d+)?$/.test(trimmed)) return null;

  // Must contain a separator or month name
  if (!/[-/.,\s]/.test(trimmed)) return null;

  // Handle ISO YYYY-MM-DD (or YYYY/MM/DD) with strict calendar validation (rejects e.g. 2026-02-30)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoMatch) {
    return buildValidatedUtcDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  // Handle slash/dash numeric dates like MM/DD/YYYY or DD/MM/YYYY with calendar validation
  const slashMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s.*)?$/.exec(trimmed);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (first <= 12 && second <= 31) {
      return buildValidatedUtcDate(year, first, second);
    }
    if (second <= 12 && first <= 31) {
      return buildValidatedUtcDate(year, second, first);
    }
    return null;
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const year = new Date(parsed).getUTCFullYear();
  if (year < 1900 || year > 2100) return null;
  return parsed;
}

export function toNiceLabel(header: string): string {
  return header
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function inferColumnMappings(headers: string[], rows: CsvRow[]): ColumnMapping[] {
  const sampleScanLimit = Math.min(rows.length, 1500);

  return headers.map((sourceKey) => {
    const samples: string[] = [];
    const distinct = new Set<string>();
    let nonEmpty = 0;
    let emptyCount = 0;
    let numericHits = 0;
    let currencyHits = 0;
    let percentHits = 0;
    let dateHits = 0;

    for (let i = 0; i < rows.length; i++) {
      const val = (rows[i]?.[sourceKey] ?? '').trim();
      if (!val) {
        emptyCount++;
        continue;
      }
      nonEmpty++;
      if (distinct.size < 500) {
        distinct.add(val);
      }
      if (samples.length < 3 && !samples.includes(val)) {
        samples.push(val);
      }
      if (i < sampleScanLimit) {
        if (CURRENCY_SYMBOL_PATTERN.test(val) && parseNumericValue(val) !== null) {
          currencyHits++;
          numericHits++;
        } else if (PERCENT_PATTERN.test(val) && parseNumericValue(val) !== null) {
          percentHits++;
          numericHits++;
        } else if (parseNumericValue(val) !== null) {
          numericHits++;
        } else if (parseDateTimestamp(val) !== null) {
          dateHits++;
        }
      }
    }

    const scannedNonEmpty = Math.min(nonEmpty, sampleScanLimit);
    const numRatio = scannedNonEmpty > 0 ? numericHits / scannedNonEmpty : 0;
    const dateRatio = scannedNonEmpty > 0 ? dateHits / scannedNonEmpty : 0;
    const currencyRatio = scannedNonEmpty > 0 ? currencyHits / scannedNonEmpty : 0;
    const percentRatio = scannedNonEmpty > 0 ? percentHits / scannedNonEmpty : 0;

    const looksLikeId = ID_NAME_PATTERN.test(sourceKey.trim());
    const looksLikeCurrencyName = /(price|revenue|amount|cost|spend|mrr|arr|total|sales|profit|budget|fee|salary|income)/i.test(
      sourceKey
    );
    const looksLikePercentName = /(rate|pct|percent|margin|ratio|discount|ctr|conversion)/i.test(
      sourceKey
    );

    let detectedType: DetectedType = 'text';
    if (scannedNonEmpty > 0) {
      if (dateRatio >= 0.75) {
        detectedType = 'date';
      } else if (numRatio >= 0.8 && !looksLikeId) {
        if (currencyRatio >= 0.4 || (looksLikeCurrencyName && percentRatio < 0.3)) {
          detectedType = 'currency';
        } else if (percentRatio >= 0.4 || looksLikePercentName) {
          detectedType = 'percent';
        } else {
          detectedType = 'number';
        }
      } else if (
        distinct.size > 0 &&
        distinct.size <= 45 &&
        (distinct.size / Math.max(nonEmpty, 1) <= 0.5 || nonEmpty <= 30) &&
        !looksLikeId
      ) {
        detectedType = 'category';
      } else {
        detectedType = 'text';
      }
    }

    let role: ColumnRole = 'label';
    let format: ColumnFormat = 'text';
    let aggregation: AggregationType = 'count';

    if (detectedType === 'date') {
      role = 'date';
      format = 'date';
      aggregation = 'count';
    } else if (detectedType === 'currency') {
      role = 'metric';
      format = 'currency';
      aggregation = 'sum';
    } else if (detectedType === 'percent') {
      role = 'metric';
      format = 'percent';
      aggregation = 'avg';
    } else if (detectedType === 'number') {
      role = 'metric';
      format = 'number';
      aggregation = 'sum';
    } else if (detectedType === 'category') {
      role = 'category';
      format = 'text';
      aggregation = 'count';
    } else {
      role = 'label';
      format = 'text';
      aggregation = 'count';
    }

    return {
      sourceKey,
      label: toNiceLabel(sourceKey),
      detectedType,
      role,
      format,
      aggregation,
      samples,
      uniqueCount: distinct.size,
      emptyCount,
      visibleInTable: true,
    };
  });
}

export function buildDefaultChartConfigs(mappings: ColumnMapping[]): DashboardViewConfigs {
  const active = mappings.filter((m) => m.role !== 'ignore');
  const dateCols = active.filter((m) => m.role === 'date');
  const categoryCols = active.filter((m) => m.role === 'category');
  const metricCols = active.filter((m) => m.role === 'metric');
  const fallbackCategory = categoryCols[0] ?? active.find((m) => m.role === 'label') ?? active[0];
  const secondCategory = categoryCols[1] ?? categoryCols[0] ?? fallbackCategory;
  const primaryMetric = metricCols[0];

  return {
    bar: {
      categoryKey: fallbackCategory?.sourceKey ?? '',
      metricKey: primaryMetric?.sourceKey ?? '__count__',
      aggregation: primaryMetric?.aggregation ?? 'count',
      limit: 8,
    },
    line: {
      dateKey: dateCols[0]?.sourceKey ?? '',
      metricKey: primaryMetric?.sourceKey ?? '__count__',
      aggregation: primaryMetric?.aggregation ?? 'count',
      granularity: 'month',
    },
    donut: {
      categoryKey: secondCategory?.sourceKey ?? fallbackCategory?.sourceKey ?? '',
      metricKey: primaryMetric?.sourceKey ?? '__count__',
      aggregation: primaryMetric?.aggregation ?? 'count',
      maxSlices: 6,
    },
  };
}
