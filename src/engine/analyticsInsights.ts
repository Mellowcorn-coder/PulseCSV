import { formatMetricValue } from '@/lib/utils';
import type {
  AggregationType,
  BarChartConfig,
  ColumnMapping,
  CsvRow,
  DonutChartConfig,
  LineChartConfig,
  TimeGranularity,
} from '@/types/dataset';
import { parseDateTimestamp, parseNumericValue } from './csvInference';
import {
  aggregateBarData,
  aggregateLineData,
  extractDistinctCategoryValues,
} from './queryEngine';

export interface AutomatedInsight {
  id: string;
  type: 'leader' | 'trend' | 'anomaly' | 'correlation' | 'concentration';
  title: string;
  summary: string;
  evidence: string;
  badge: string;
  filterHint?: {
    columnKey: string;
    value: string;
  };
}

export interface BlueprintKpiRecommendation {
  columnKey: string;
  label: string;
  aggregation: AggregationType;
  reason: string;
  accepted: boolean;
}

export interface BlueprintChartRecommendation {
  slot: 'line' | 'bar' | 'donut';
  title: string;
  reason: string;
  accepted: boolean;
  available: boolean;
  config:
    | { slot: 'line'; value: LineChartConfig }
    | { slot: 'bar'; value: BarChartConfig }
    | { slot: 'donut'; value: DonutChartConfig };
}

export interface DashboardBlueprint {
  summary: string;
  kpis: BlueprintKpiRecommendation[];
  charts: BlueprintChartRecommendation[];
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 6) return null;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return null;
  return num / denom;
}

function getNumericColumnStats(rows: CsvRow[], columnKey: string) {
  let count = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  const values: number[] = [];

  for (let i = 0; i < rows.length; i++) {
    const val = parseNumericValue(rows[i]?.[columnKey]);
    if (val === null) continue;
    count++;
    sum += val;
    if (val < min) min = val;
    if (val > max) max = val;
    values.push(val);
  }

  const mean = count > 0 ? sum / count : 0;
  let variance = 0;
  if (count > 1) {
    for (let i = 0; i < values.length; i++) {
      const d = values[i] - mean;
      variance += d * d;
    }
    variance /= count;
  }

  return {
    count,
    sum,
    mean,
    min: count > 0 ? min : 0,
    max: count > 0 ? max : 0,
    stdDev: Math.sqrt(variance),
    values,
  };
}

export function generateAutomatedInsights(
  rows: CsvRow[],
  mappings: ColumnMapping[]
): AutomatedInsight[] {
  if (rows.length < 2) return [];

  const active = mappings.filter((m) => m.role !== 'ignore');
  const metrics = active.filter((m) => m.role === 'metric');
  const categories = active.filter(
    (m) => m.role === 'category' && m.uniqueCount >= 2 && m.uniqueCount <= 40
  );
  const dateCol = active.find((m) => m.role === 'date');
  const primaryMetric = metrics[0];
  const insights: AutomatedInsight[] = [];

  // 1. Category leader & laggard insight
  if (categories.length > 0) {
    const cat = categories[0];
    const agg: AggregationType = primaryMetric ? primaryMetric.aggregation : 'count';
    const metricKey = primaryMetric ? primaryMetric.sourceKey : '__count__';
    const ranked = aggregateBarData(rows, {
      categoryKey: cat.sourceKey,
      metricKey,
      aggregation: agg,
      limit: 20,
    });

    if (ranked.length >= 2) {
      const top = ranked[0];
      const bottom = ranked[ranked.length - 1];
      const total = ranked.reduce((acc, r) => acc + Math.max(0, r.value), 0);
      const topShare = total > 0 ? (top.value / total) * 100 : 0;
      const fmt = primaryMetric && agg !== 'count' ? primaryMetric.format : 'number';
      const metricLabel = primaryMetric ? primaryMetric.label : 'Records';

      insights.push({
        id: `leader-${cat.sourceKey}-${metricKey}`,
        type: 'leader',
        title: `Top ${cat.label}: ${top.name}`,
        summary: `${top.name} leads ${metricLabel} at ${formatMetricValue(top.value, fmt)}${
          total > 0 ? ` (${topShare.toFixed(1)}% of total)` : ''
        }, while ${bottom.name} is lowest at ${formatMetricValue(bottom.value, fmt)}.`,
        evidence: `${top.count.toLocaleString()} rows in ${top.name} vs ${bottom.count.toLocaleString()} in ${bottom.name}`,
        badge: 'Top Performer',
        filterHint: { columnKey: cat.sourceKey, value: top.name },
      });
    }
  }

  // 2. Time-series trend & period-over-period change
  if (dateCol) {
    const metricKey = primaryMetric ? primaryMetric.sourceKey : '__count__';
    const agg: AggregationType = primaryMetric ? primaryMetric.aggregation : 'count';
    let series = aggregateLineData(rows, {
      dateKey: dateCol.sourceKey,
      metricKey,
      aggregation: agg,
      granularity: 'month',
    });
    let granLabel = 'month';
    if (series.length < 3) {
      const weekly = aggregateLineData(rows, {
        dateKey: dateCol.sourceKey,
        metricKey,
        aggregation: agg,
        granularity: 'week',
      });
      if (weekly.length >= 3) {
        series = weekly;
        granLabel = 'week';
      }
    }

    if (series.length >= 2) {
      const latest = series[series.length - 1];
      const prev = series[series.length - 2];
      const peak = series.reduce((best, cur) => (cur.value > best.value ? cur : best), series[0]);
      const fmt = primaryMetric && agg !== 'count' ? primaryMetric.format : 'number';
      const metricLabel = primaryMetric ? primaryMetric.label : 'Record count';

      if (prev.value !== 0) {
        const pctDelta = ((latest.value - prev.value) / Math.abs(prev.value)) * 100;
        const dirWord = pctDelta >= 0 ? 'increased' : 'decreased';
        insights.push({
          id: `trend-${dateCol.sourceKey}`,
          type: 'trend',
          title: `${metricLabel} ${dirWord} ${Math.abs(pctDelta).toFixed(1)}% in ${latest.label}`,
          summary: `Compared to ${prev.label} (${formatMetricValue(prev.value, fmt)}), ${latest.label} reached ${formatMetricValue(latest.value, fmt)}. Peak ${granLabel} was ${peak.label} at ${formatMetricValue(peak.value, fmt)}.`,
          evidence: `Across ${series.length} ${granLabel}s (${latest.count.toLocaleString()} rows in ${latest.label})`,
          badge: pctDelta >= 0 ? 'Upward Shift' : 'Downward Shift',
        });
      }

      // Check for anomalous period spike/drop via z-score
      if (series.length >= 4) {
        const vals = series.map((p) => p.value);
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
        if (std > 0) {
          let maxZPoint = series[0];
          let maxZ = 0;
          for (const pt of series) {
            const z = Math.abs(pt.value - mean) / std;
            if (z > maxZ) {
              maxZ = z;
              maxZPoint = pt;
            }
          }
          if (maxZ >= 1.65) {
            const above = maxZPoint.value >= mean;
            insights.push({
              id: `period-anomaly-${maxZPoint.bucketKey}`,
              type: 'anomaly',
              title: `Unusual ${above ? 'spike' : 'drop'} in ${maxZPoint.label}`,
              summary: `${maxZPoint.label} recorded ${formatMetricValue(maxZPoint.value, fmt)} vs the ${granLabel}ly average of ${formatMetricValue(mean, fmt)} (${maxZ.toFixed(1)}σ deviation).`,
              evidence: `${maxZPoint.count.toLocaleString()} records in ${maxZPoint.label}`,
              badge: 'Period Anomaly',
            });
          }
        }
      }
    }
  }

  // 3. Pairwise metric correlation (e.g., discount vs profit, seats vs MRR)
  if (metrics.length >= 2) {
    let bestPair: {
      m1: ColumnMapping;
      m2: ColumnMapping;
      r: number;
      n: number;
    } | null = null;

    for (let i = 0; i < Math.min(metrics.length, 4); i++) {
      for (let j = i + 1; j < Math.min(metrics.length, 4); j++) {
        const m1 = metrics[i];
        const m2 = metrics[j];
        const xs: number[] = [];
        const ys: number[] = [];
        for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
          const x = parseNumericValue(rows[rowIdx]?.[m1.sourceKey]);
          const y = parseNumericValue(rows[rowIdx]?.[m2.sourceKey]);
          if (x !== null && y !== null) {
            xs.push(x);
            ys.push(y);
          }
        }
        const r = pearsonCorrelation(xs, ys);
        if (r !== null && Math.abs(r) >= 0.3) {
          if (!bestPair || Math.abs(r) > Math.abs(bestPair.r)) {
            bestPair = { m1, m2, r, n: xs.length };
          }
        }
      }
    }

    if (bestPair) {
      const strength = Math.abs(bestPair.r) >= 0.7 ? 'Strong' : 'Moderate';
      const direction = bestPair.r >= 0 ? 'positive' : 'negative';
      insights.push({
        id: `corr-${bestPair.m1.sourceKey}-${bestPair.m2.sourceKey}`,
        type: 'correlation',
        title: `${strength} ${direction} link: ${bestPair.m1.label} & ${bestPair.m2.label}`,
        summary: `Higher ${bestPair.m1.label} tends to move ${
          bestPair.r >= 0 ? 'upward' : 'downward'
        } with ${bestPair.m2.label} (Pearson r = ${bestPair.r.toFixed(2)}).`,
        evidence: `Calculated across ${bestPair.n.toLocaleString()} paired numeric records`,
        badge: 'Correlation',
      });
    }
  }

  // 4. Metric outlier / spread check if no anomaly insight yet
  if (!insights.some((i) => i.type === 'anomaly') && primaryMetric && rows.length >= 10) {
    const stats = getNumericColumnStats(rows, primaryMetric.sourceKey);
    if (stats.stdDev > 0) {
      const zMax = (stats.max - stats.mean) / stats.stdDev;
      if (zMax >= 2.5) {
        insights.push({
          id: `spread-${primaryMetric.sourceKey}`,
          type: 'anomaly',
          title: `High-value outliers in ${primaryMetric.label}`,
          summary: `Peak ${primaryMetric.label} reaches ${formatMetricValue(
            stats.max,
            primaryMetric.format
          )}, which is ${zMax.toFixed(1)}σ above the mean of ${formatMetricValue(
            stats.mean,
            primaryMetric.format
          )}.`,
          evidence: `Range: ${formatMetricValue(stats.min, primaryMetric.format)} to ${formatMetricValue(stats.max, primaryMetric.format)}`,
          badge: 'Outlier Signal',
        });
      }
    }
  }

  return insights.slice(0, 4);
}

export function generateSuggestedQuestions(
  mappings: ColumnMapping[],
  rows: CsvRow[]
): string[] {
  const active = mappings.filter((m) => m.role !== 'ignore');
  const metrics = active.filter((m) => m.role === 'metric');
  const categories = active.filter(
    (m) => m.role === 'category' && m.uniqueCount >= 2 && m.uniqueCount <= 60
  );
  const labels = active.filter((m) => m.role === 'label');
  const dateCol = active.find((m) => m.role === 'date');

  const primaryMetric = metrics[0];
  const secondaryMetric = metrics[1];
  const primaryCat = categories[0];
  const secondaryCat = categories[1] ?? labels.find((l) => l.uniqueCount > 1 && l.uniqueCount < rows.length * 0.8);

  const questions: string[] = [];

  if (primaryCat && primaryMetric) {
    questions.push(`Which ${primaryCat.label} has the highest total ${primaryMetric.label}?`);
  } else if (primaryCat) {
    questions.push(`Which ${primaryCat.label} has the most records?`);
  }

  if (secondaryCat && primaryMetric) {
    questions.push(`What are the top 5 ${secondaryCat.label} by ${primaryMetric.label}?`);
  } else if (primaryCat && primaryMetric) {
    questions.push(`What are the top 5 ${primaryCat.label} by ${primaryMetric.label}?`);
  }

  if (primaryMetric) {
    questions.push(`What is the average ${primaryMetric.label}?`);
  }

  if (secondaryMetric && primaryCat) {
    questions.push(`Which ${primaryCat.label} has the lowest ${secondaryMetric.label}?`);
  } else if (primaryMetric && primaryCat) {
    questions.push(`Which ${primaryCat.label} has the lowest ${primaryMetric.label}?`);
  }

  if (dateCol && primaryMetric) {
    questions.push(`Show monthly ${primaryMetric.label} trends by ${dateCol.label}.`);
  } else if (dateCol) {
    questions.push(`Show monthly record volume trends by ${dateCol.label}.`);
  }

  if (primaryMetric) {
    questions.push(`Are there any unusual patterns or outliers in ${primaryMetric.label}?`);
  } else {
    questions.push(`Are there any unusual patterns in this dataset?`);
  }

  return Array.from(new Set(questions)).slice(0, 6);
}

export function generateDashboardBlueprint(
  rows: CsvRow[],
  mappings: ColumnMapping[]
): DashboardBlueprint {
  const active = mappings.filter((m) => m.role !== 'ignore');
  const metrics = active.filter((m) => m.role === 'metric');
  const categories = active.filter((m) => m.role === 'category');
  const dateCols = active.filter((m) => m.role === 'date');

  // Score metrics by coverage & variance
  const scoredMetrics = metrics
    .map((m) => {
      const stats = getNumericColumnStats(rows, m.sourceKey);
      const coverage = rows.length > 0 ? stats.count / rows.length : 0;
      const hasVariance = stats.max > stats.min ? 1 : 0;
      const score = coverage * 2 + hasVariance * 2 + (m.format === 'currency' ? 1 : 0);
      return { mapping: m, stats, coverage, score };
    })
    .filter((item) => item.coverage >= 0.25)
    .sort((a, b) => b.score - a.score);

  const kpis: BlueprintKpiRecommendation[] = scoredMetrics.slice(0, 3).map((item) => ({
    columnKey: item.mapping.sourceKey,
    label: item.mapping.label,
    aggregation: item.mapping.aggregation,
    reason: `${(item.coverage * 100).toFixed(0)}% numeric coverage · range ${formatMetricValue(
      item.stats.min,
      item.mapping.format,
      true
    )} to ${formatMetricValue(item.stats.max, item.mapping.format, true)}`,
    accepted: true,
  }));

  const primaryMetric = scoredMetrics[0]?.mapping;
  const metricKey = primaryMetric?.sourceKey ?? '__count__';
  const metricAgg: AggregationType = primaryMetric?.aggregation ?? 'count';
  const metricLabel = primaryMetric?.label ?? 'Record Count';

  // Score categories for Bar & Donut
  const scoredCategories = categories
    .map((c) => {
      const distinct = extractDistinctCategoryValues(rows, c.sourceKey, 100);
      const validDistinct = distinct.filter((d) => d.value !== '(Empty)');
      const count = validDistinct.length;
      const coverage =
        rows.length > 0
          ? validDistinct.reduce((acc, d) => acc + d.count, 0) / rows.length
          : 0;
      return { mapping: c, count, coverage };
    })
    .filter((item) => item.count >= 2 && item.coverage >= 0.3);

  // Best Donut category: 2..7 slices
  const donutCandidate =
    scoredCategories
      .filter((c) => c.count <= 8)
      .sort((a, b) => Math.abs(a.count - 5) - Math.abs(b.count - 5))[0] ??
    scoredCategories[0];

  // Best Bar category: prefer a different category from donut if available (3..15 bars)
  const barCandidate =
    scoredCategories.find(
      (c) =>
        c.mapping.sourceKey !== donutCandidate?.mapping.sourceKey && c.count >= 2 && c.count <= 20
    ) ??
    scoredCategories[0];

  // Best Date column for Line chart: check >= 2 time buckets
  let bestDate: { mapping: ColumnMapping; granularity: TimeGranularity; points: number } | null =
    null;
  for (const dCol of dateCols) {
    let validDates = 0;
    for (let i = 0; i < Math.min(rows.length, 500); i++) {
      if (parseDateTimestamp(rows[i]?.[dCol.sourceKey]) !== null) validDates++;
    }
    if (validDates < 2) continue;

    const monthly = aggregateLineData(rows, {
      dateKey: dCol.sourceKey,
      metricKey,
      aggregation: metricAgg,
      granularity: 'month',
    });
    if (monthly.length >= 3) {
      bestDate = { mapping: dCol, granularity: 'month', points: monthly.length };
      break;
    }
    const daily = aggregateLineData(rows, {
      dateKey: dCol.sourceKey,
      metricKey,
      aggregation: metricAgg,
      granularity: 'day',
    });
    if (daily.length >= 2) {
      bestDate = { mapping: dCol, granularity: 'day', points: daily.length };
      break;
    }
  }

  const charts: BlueprintChartRecommendation[] = [];

  if (bestDate) {
    charts.push({
      slot: 'line',
      title: `${metricLabel} Over Time`,
      reason: `"${bestDate.mapping.label}" spans ${bestDate.points} ${bestDate.granularity}ly periods with reliable date coverage.`,
      accepted: true,
      available: true,
      config: {
        slot: 'line',
        value: {
          dateKey: bestDate.mapping.sourceKey,
          metricKey,
          aggregation: metricAgg,
          granularity: bestDate.granularity,
        },
      },
    });
  }

  if (barCandidate) {
    charts.push({
      slot: 'bar',
      title: `${metricLabel} by ${barCandidate.mapping.label}`,
      reason: `"${barCandidate.mapping.label}" has ${barCandidate.count} distinct groups, ideal for ranked bar comparisons.`,
      accepted: true,
      available: true,
      config: {
        slot: 'bar',
        value: {
          categoryKey: barCandidate.mapping.sourceKey,
          metricKey,
          aggregation: metricAgg,
          limit: Math.min(10, Math.max(5, barCandidate.count)),
        },
      },
    });
  }

  if (donutCandidate) {
    charts.push({
      slot: 'donut',
      title: `${metricLabel} Share by ${donutCandidate.mapping.label}`,
      reason: `"${donutCandidate.mapping.label}" has ${donutCandidate.count} segments for a clean proportional breakdown.`,
      accepted: true,
      available: true,
      config: {
        slot: 'donut',
        value: {
          categoryKey: donutCandidate.mapping.sourceKey,
          metricKey,
          aggregation: metricAgg,
          maxSlices: 6,
        },
      },
    });
  }

  const summary =
    charts.length > 0
      ? `Recommended ${kpis.length} KPI metric${kpis.length === 1 ? '' : 's'} and ${charts.length} high-signal chart${charts.length === 1 ? '' : 's'} tailored to your mapped schema.`
      : 'Not enough numeric, category, or date columns mapped yet to recommend analytical charts.';

  return { summary, kpis, charts };
}
