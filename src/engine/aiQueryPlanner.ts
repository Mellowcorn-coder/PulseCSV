import { formatMetricValue } from '@/lib/utils';
import type {
  AggregationType,
  ColumnFormat,
  ColumnMapping,
  CsvRow,
  PinnedChartWidget,
  TimeGranularity,
} from '@/types/dataset';
import { generateAutomatedInsights } from './analyticsInsights';
import { parseNumericValue } from './csvInference';
import { aggregateBarData, aggregateLineData, aggregateValues } from './queryEngine';

export type QueryIntent =
  | 'aggregate'
  | 'rank_top'
  | 'rank_bottom'
  | 'trend'
  | 'anomaly'
  | 'correlation'
  | 'summary';

export interface ValidatedChartSpec {
  chartType: 'bar' | 'line' | 'donut';
  title: string;
  categoryKey?: string;
  dateKey?: string;
  metricKey: string;
  aggregation: AggregationType;
  granularity?: TimeGranularity;
  limit?: number;
}

export interface AiQueryPlan {
  intent: QueryIntent;
  metricKey: string;
  aggregation: AggregationType;
  groupByKey?: string;
  dateKey?: string;
  secondMetricKey?: string;
  granularity?: TimeGranularity;
  limit: number;
}

export interface SupportingRowItem {
  label: string;
  valueFormatted: string;
  rawValue: number;
  count: number;
}

export interface AiAnalysisResult {
  question: string;
  plan: AiQueryPlan;
  answer: string;
  calculationTrace: string;
  headlineStats: Array<{ label: string; value: string }>;
  supportingRows: SupportingRowItem[];
  recommendedChart: ValidatedChartSpec | null;
  providerLabel: string;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function extractRequestedLimit(question: string): number {
  const digitMatch = /\b(?:top|bottom|first|last)\s+(\d{1,2})\b/i.exec(question);
  if (digitMatch) {
    return Math.max(1, Math.min(25, Number(digitMatch[1])));
  }
  const wordMatch = /\b(?:top|bottom|first|last)\s+(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\b/i.exec(
    question
  );
  if (wordMatch) {
    return NUMBER_WORDS[wordMatch[1].toLowerCase()] ?? 5;
  }
  return 5;
}

function scoreColumnMatch(questionLower: string, tokens: string[], col: ColumnMapping): number {
  const labelLower = col.label.toLowerCase();
  const keyLower = col.sourceKey.toLowerCase().replace(/[_-]+/g, ' ');
  let score = 0;

  if (questionLower.includes(labelLower)) score += 12;
  if (questionLower.includes(keyLower)) score += 10;

  const colTokens = new Set([...tokenize(labelLower), ...tokenize(keyLower)]);
  for (const token of tokens) {
    if (token.length < 2) continue;
    if (colTokens.has(token)) {
      score += 5;
    } else {
      // Singular/plural prefix match (e.g., products -> product)
      for (const ct of colTokens) {
        if (
          (ct.length >= 4 && token.startsWith(ct)) ||
          (token.length >= 4 && ct.startsWith(token))
        ) {
          score += 3.5;
        }
      }
    }
  }

  // Domain synonyms for common metric phrasing when user says "revenue", "order value", "sales"
  if (col.role === 'metric') {
    if (
      /\b(revenue|sales|order value|amount|spend|income|mrr|arr)\b/i.test(questionLower) &&
      /(revenue|sales|amount|mrr|arr|total|price|spend|value)/i.test(labelLower)
    ) {
      score += 4;
    }
    if (
      /\b(profit|margin|earnings)\b/i.test(questionLower) &&
      /(profit|margin|net|earnings)/i.test(labelLower)
    ) {
      score += 5;
    }
    if (
      /\b(quantity|units|volume|seats|count)\b/i.test(questionLower) &&
      /(quantity|units|qty|seats|volume)/i.test(labelLower)
    ) {
      score += 4;
    }
  }

  return score;
}

function findBestColumns(question: string, candidates: ColumnMapping[]): ColumnMapping[] {
  const qLower = question.toLowerCase();
  const tokens = tokenize(question);
  return candidates
    .map((col) => ({ col, score: scoreColumnMatch(qLower, tokens, col) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.col);
}

export function validateChartSpec(
  spec: ValidatedChartSpec | null | undefined,
  mappings: ColumnMapping[]
): ValidatedChartSpec | null {
  if (!spec) return null;
  const active = mappings.filter((m) => m.role !== 'ignore');
  const byKey = new Map(active.map((m) => [m.sourceKey, m]));

  const metricCol =
    spec.metricKey === '__count__' ? null : byKey.get(spec.metricKey);
  const resolvedMetricKey = metricCol ? metricCol.sourceKey : '__count__';
  const resolvedAgg: AggregationType =
    resolvedMetricKey === '__count__' ? 'count' : spec.aggregation || metricCol?.aggregation || 'sum';

  if (spec.chartType === 'line') {
    const dateCol =
      (spec.dateKey && byKey.get(spec.dateKey)?.role === 'date'
        ? byKey.get(spec.dateKey)
        : undefined) ?? active.find((m) => m.role === 'date');
    if (!dateCol) return null;
    return {
      chartType: 'line',
      title: spec.title || `${metricCol?.label ?? 'Records'} Over Time`,
      dateKey: dateCol.sourceKey,
      metricKey: resolvedMetricKey,
      aggregation: resolvedAgg,
      granularity: spec.granularity ?? 'month',
    };
  }

  const catCol =
    (spec.categoryKey && byKey.get(spec.categoryKey)) ??
    active.find((m) => m.role === 'category') ??
    active.find((m) => m.role === 'label');
  if (!catCol) return null;

  return {
    chartType: spec.chartType === 'donut' ? 'donut' : 'bar',
    title: spec.title || `${metricCol?.label ?? 'Records'} by ${catCol.label}`,
    categoryKey: catCol.sourceKey,
    metricKey: resolvedMetricKey,
    aggregation: resolvedAgg,
    limit: Math.max(2, Math.min(25, spec.limit ?? 8)),
  };
}

export function validateQueryPlan(
  rawPlan: Partial<AiQueryPlan>,
  mappings: ColumnMapping[]
): AiQueryPlan {
  const active = mappings.filter((m) => m.role !== 'ignore');
  const metrics = active.filter((m) => m.role === 'metric');
  const categories = active.filter((m) => m.role === 'category' || m.role === 'label');
  const dates = active.filter((m) => m.role === 'date');

  const metricExists =
    rawPlan.metricKey === '__count__' ||
    metrics.some((m) => m.sourceKey === rawPlan.metricKey);
  const metricKey = metricExists
    ? (rawPlan.metricKey as string)
    : (metrics[0]?.sourceKey ?? '__count__');

  const matchedMetric = metrics.find((m) => m.sourceKey === metricKey);
  const aggregation: AggregationType =
    metricKey === '__count__'
      ? 'count'
      : rawPlan.aggregation ?? matchedMetric?.aggregation ?? 'sum';

  const groupByKey =
    rawPlan.groupByKey && categories.some((c) => c.sourceKey === rawPlan.groupByKey)
      ? rawPlan.groupByKey
      : undefined;

  const dateKey =
    rawPlan.dateKey && dates.some((d) => d.sourceKey === rawPlan.dateKey)
      ? rawPlan.dateKey
      : dates[0]?.sourceKey;

  const secondMetricKey =
    rawPlan.secondMetricKey &&
    rawPlan.secondMetricKey !== metricKey &&
    metrics.some((m) => m.sourceKey === rawPlan.secondMetricKey)
      ? rawPlan.secondMetricKey
      : undefined;

  const allowedIntents: QueryIntent[] = [
    'aggregate',
    'rank_top',
    'rank_bottom',
    'trend',
    'anomaly',
    'correlation',
    'summary',
  ];
  const intent: QueryIntent = allowedIntents.includes(rawPlan.intent as QueryIntent)
    ? (rawPlan.intent as QueryIntent)
    : 'summary';

  return {
    intent,
    metricKey,
    aggregation,
    groupByKey,
    dateKey,
    secondMetricKey,
    granularity: rawPlan.granularity ?? 'month',
    limit: Math.max(1, Math.min(25, rawPlan.limit ?? 5)),
  };
}

export function planQuestionDeterministically(
  question: string,
  mappings: ColumnMapping[]
): AiQueryPlan {
  const q = question.toLowerCase();
  const active = mappings.filter((m) => m.role !== 'ignore');
  const metrics = active.filter((m) => m.role === 'metric');
  const groupCandidates = active.filter((m) => m.role === 'category' || m.role === 'label');
  const dates = active.filter((m) => m.role === 'date');

  const matchedMetrics = findBestColumns(question, metrics);
  const nonIdGroupCandidates = groupCandidates.filter(
    (c) =>
      c.role === 'category' ||
      !/(^id$|_id$|id$|^uuid|^code$)/i.test(c.sourceKey)
  );
  const matchedGroups = findBestColumns(question, nonIdGroupCandidates);
  const matchedDates = findBestColumns(question, dates);

  const primaryMetric = matchedMetrics[0] ?? metrics[0];
  const secondMetric = matchedMetrics[1];
  const groupCol = matchedGroups[0];
  const dateCol = matchedDates[0] ?? dates[0];
  const limit = extractRequestedLimit(question);

  // Detect aggregation
  let aggregation: AggregationType = primaryMetric?.aggregation ?? 'sum';
  if (/\b(average|avg|mean)\b/i.test(q)) aggregation = 'avg';
  else if (/\b(minimum|min|lowest|smallest|least)\b/i.test(q) && !groupCol) aggregation = 'min';
  else if (/\b(maximum|max|largest|biggest)\b/i.test(q) && !groupCol) aggregation = 'max';
  else if (/\b(how many|count|number of records|volume)\b/i.test(q) && matchedMetrics.length === 0) {
    aggregation = 'count';
  } else if (/\b(total|sum)\b/i.test(q)) {
    aggregation = 'sum';
  }

  const metricKey =
    aggregation === 'count' && matchedMetrics.length === 0
      ? '__count__'
      : (primaryMetric?.sourceKey ?? '__count__');

  // Detect intent
  let intent: QueryIntent = 'summary';
  let granularity: TimeGranularity = 'month';

  if (/\b(unusual|anomal|outlier|spike|strange|weird|unexpected)\b/i.test(q)) {
    intent = 'anomaly';
  } else if (/\b(correlat|relationship|relate|impact|affect|between|vs\.?)\b/i.test(q) && metrics.length >= 2) {
    intent = 'correlation';
  } else if (/\b(trend|over time|monthly|weekly|daily|by month|by week|by day|progression|history)\b/i.test(q)) {
    intent = 'trend';
    if (/\b(daily|by day)\b/i.test(q)) granularity = 'day';
    else if (/\b(weekly|by week)\b/i.test(q)) granularity = 'week';
    else granularity = 'month';
  } else if (/\b(lowest|worst|least|bottom|smallest|cheapest)\b/i.test(q)) {
    intent = groupCol || groupCandidates[0] ? 'rank_bottom' : 'aggregate';
  } else if (/\b(highest|top|best|most|largest|biggest|leading|leader|which)\b/i.test(q)) {
    intent = groupCol || groupCandidates[0] ? 'rank_top' : 'aggregate';
  } else if (/\b(average|avg|mean|total|sum|how many|count)\b/i.test(q)) {
    const wantsBreakdown = /\b(by|per|each|every|across)\b/i.test(q);
    intent = wantsBreakdown && groupCol ? 'rank_top' : 'aggregate';
  }

  return validateQueryPlan(
    {
      intent,
      metricKey,
      aggregation,
      groupByKey:
        intent === 'aggregate'
          ? undefined
          : (groupCol?.sourceKey ??
            (intent === 'rank_top' || intent === 'rank_bottom'
              ? (nonIdGroupCandidates.find((c) => c.role === 'category')?.sourceKey ??
                nonIdGroupCandidates[0]?.sourceKey)
              : undefined)),
      dateKey: dateCol?.sourceKey,
      secondMetricKey: secondMetric?.sourceKey ?? metrics[1]?.sourceKey,
      granularity,
      limit,
    },
    mappings
  );
}

export function executeQueryPlan(
  question: string,
  rawPlan: Partial<AiQueryPlan>,
  rows: CsvRow[],
  mappings: ColumnMapping[],
  providerLabel = 'Local Deterministic Engine'
): AiAnalysisResult {
  const plan = validateQueryPlan(rawPlan, mappings);
  const byKey = new Map(mappings.map((m) => [m.sourceKey, m]));
  const metricCol = plan.metricKey === '__count__' ? null : byKey.get(plan.metricKey);
  const metricLabel = metricCol?.label ?? 'Record Count';
  const metricFormat: ColumnFormat =
    plan.metricKey === '__count__' || plan.aggregation === 'count'
      ? 'number'
      : (metricCol?.format ?? 'number');

  if (rows.length === 0) {
    return {
      question,
      plan,
      answer: 'There are 0 matching records under the current filters, so no aggregation can be computed.',
      calculationTrace: '0 matching rows',
      headlineStats: [{ label: 'Matching Rows', value: '0' }],
      supportingRows: [],
      recommendedChart: null,
      providerLabel,
    };
  }

  // 1. Anomaly / Unusual patterns
  if (plan.intent === 'anomaly') {
    const insights = generateAutomatedInsights(rows, mappings);
    const anomalyInsights = insights.filter((i) => i.type === 'anomaly' || i.type === 'trend');
    const chosen = anomalyInsights.length > 0 ? anomalyInsights : insights;

    // Also compute IQR outliers for primary metric
    const nums: number[] = [];
    if (metricCol) {
      for (const r of rows) {
        const v = parseNumericValue(r[metricCol.sourceKey]);
        if (v !== null) nums.push(v);
      }
    }
    const sortedNums = [...nums].sort((a, b) => a - b);
    let outlierCount = 0;
    let upperFence = 0;
    let lowerFence = 0;
    if (sortedNums.length >= 8) {
      const q1 = sortedNums[Math.floor((sortedNums.length - 1) * 0.25)];
      const q3 = sortedNums[Math.floor((sortedNums.length - 1) * 0.75)];
      const iqr = q3 - q1;
      lowerFence = q1 - 1.5 * iqr;
      upperFence = q3 + 1.5 * iqr;
      if (iqr > 0) {
        outlierCount = nums.filter((v) => v < lowerFence || v > upperFence).length;
      }
    }

    const answerParts: string[] = [];
    if (metricCol && sortedNums.length >= 8) {
      answerParts.push(
        outlierCount > 0
          ? `Detected ${outlierCount.toLocaleString()} statistical outlier${outlierCount === 1 ? '' : 's'} in ${metricCol.label} outside the 1.5×IQR range (${formatMetricValue(lowerFence, metricFormat)} to ${formatMetricValue(upperFence, metricFormat)}).`
          : `No IQR outliers were detected in ${metricCol.label} across ${sortedNums.length.toLocaleString()} numeric values.`
      );
    }
    for (const ins of chosen.slice(0, 2)) {
      answerParts.push(`${ins.title}: ${ins.summary}`);
    }

    const chart = plan.dateKey
      ? validateChartSpec(
          {
            chartType: 'line',
            title: `${metricLabel} Trend (${plan.granularity ?? 'month'})`,
            dateKey: plan.dateKey,
            metricKey: plan.metricKey,
            aggregation: plan.aggregation,
            granularity: plan.granularity ?? 'month',
          },
          mappings
        )
      : validateChartSpec(
          {
            chartType: 'bar',
            title: `${metricLabel} Distribution`,
            categoryKey: plan.groupByKey,
            metricKey: plan.metricKey,
            aggregation: plan.aggregation,
            limit: 8,
          },
          mappings
        );

    return {
      question,
      plan,
      answer:
        answerParts.join(' ') ||
        `Analyzed ${rows.length.toLocaleString()} records; distribution appears stable without extreme period spikes.`,
      calculationTrace: `Scanned ${rows.length.toLocaleString()} rows using 1.5×IQR fences and period z-score checks.`,
      headlineStats: [
        { label: 'Rows Scanned', value: rows.length.toLocaleString() },
        ...(metricCol
          ? [{ label: `${metricCol.label} Outliers`, value: outlierCount.toLocaleString() }]
          : []),
      ],
      supportingRows: chosen.map((ins) => ({
        label: ins.title,
        valueFormatted: ins.badge,
        rawValue: 0,
        count: rows.length,
      })),
      recommendedChart: chart,
      providerLabel,
    };
  }

  // 2. Trend over time
  if (plan.intent === 'trend' && plan.dateKey) {
    const gran = plan.granularity ?? 'month';
    const series = aggregateLineData(rows, {
      dateKey: plan.dateKey,
      metricKey: plan.metricKey,
      aggregation: plan.aggregation,
      granularity: gran,
    });

    if (series.length === 0) {
      return {
        question,
        plan,
        answer: 'No valid date values were found in the mapped date column for the current rows.',
        calculationTrace: `Checked ${rows.length.toLocaleString()} rows on date column "${plan.dateKey}"`,
        headlineStats: [{ label: 'Valid Date Rows', value: '0' }],
        supportingRows: [],
        recommendedChart: null,
        providerLabel,
      };
    }

    const total = series.reduce((a, b) => a + b.value, 0);
    const avgPerPeriod = total / series.length;
    const peak = series.reduce((best, cur) => (cur.value > best.value ? cur : best), series[0]);
    const low = series.reduce((best, cur) => (cur.value < best.value ? cur : best), series[0]);
    const first = series[0];
    const latest = series[series.length - 1];
    const overallChange =
      series.length >= 2 && first.value !== 0
        ? ((latest.value - first.value) / Math.abs(first.value)) * 100
        : null;

    const chart = validateChartSpec(
      {
        chartType: 'line',
        title: `${metricLabel} by ${gran === 'month' ? 'Month' : gran === 'week' ? 'Week' : 'Day'}`,
        dateKey: plan.dateKey,
        metricKey: plan.metricKey,
        aggregation: plan.aggregation,
        granularity: gran,
      },
      mappings
    );

    return {
      question,
      plan,
      answer: `Across ${series.length} ${gran}s, ${metricLabel} (${plan.aggregation.toUpperCase()}) averaged ${formatMetricValue(
        avgPerPeriod,
        metricFormat
      )} per ${gran}. Peak was ${peak.label} at ${formatMetricValue(
        peak.value,
        metricFormat
      )}, and lowest was ${low.label} at ${formatMetricValue(low.value, metricFormat)}.${
        overallChange !== null
          ? ` From ${first.label} to ${latest.label}, it changed by ${
              overallChange >= 0 ? '+' : ''
            }${overallChange.toFixed(1)}%.`
          : ''
      }`,
      calculationTrace: `Grouped ${rows.length.toLocaleString()} rows by ${gran} using "${byKey.get(plan.dateKey)?.label ?? plan.dateKey}" · ${plan.aggregation.toUpperCase()}(${metricLabel})`,
      headlineStats: [
        { label: `Peak (${peak.label})`, value: formatMetricValue(peak.value, metricFormat) },
        { label: `Avg / ${gran}`, value: formatMetricValue(avgPerPeriod, metricFormat) },
        { label: 'Periods', value: String(series.length) },
      ],
      supportingRows: series.slice(-8).map((p) => ({
        label: p.label,
        valueFormatted: formatMetricValue(p.value, metricFormat),
        rawValue: p.value,
        count: p.count,
      })),
      recommendedChart: chart,
      providerLabel,
    };
  }

  // 3. Correlation between two metrics
  if (plan.intent === 'correlation' && metricCol && plan.secondMetricKey) {
    const secondCol = byKey.get(plan.secondMetricKey);
    if (secondCol) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of rows) {
        const x = parseNumericValue(r[metricCol.sourceKey]);
        const y = parseNumericValue(r[secondCol.sourceKey]);
        if (x !== null && y !== null) {
          xs.push(x);
          ys.push(y);
        }
      }
      if (xs.length >= 4) {
        const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
        const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
        let num = 0;
        let denX = 0;
        let denY = 0;
        for (let i = 0; i < xs.length; i++) {
          num += (xs[i] - meanX) * (ys[i] - meanY);
          denX += (xs[i] - meanX) ** 2;
          denY += (ys[i] - meanY) ** 2;
        }
        const denom = Math.sqrt(denX * denY);
        const rVal = denom > 0 ? num / denom : 0;
        const strength =
          Math.abs(rVal) >= 0.7 ? 'strong' : Math.abs(rVal) >= 0.35 ? 'moderate' : 'weak';
        const direction = rVal >= 0 ? 'positive' : 'negative';

        return {
          question,
          plan,
          answer: `There is a ${strength} ${direction} correlation (Pearson r = ${rVal.toFixed(
            3
          )}) between ${metricCol.label} (mean ${formatMetricValue(
            meanX,
            metricCol.format
          )}) and ${secondCol.label} (mean ${formatMetricValue(
            meanY,
            secondCol.format
          )}) across ${xs.length.toLocaleString()} paired records.`,
          calculationTrace: `Computed Pearson correlation on ${xs.length.toLocaleString()} non-null pairs of "${metricCol.label}" and "${secondCol.label}".`,
          headlineStats: [
            { label: 'Pearson r', value: rVal.toFixed(3) },
            { label: `Mean ${metricCol.label}`, value: formatMetricValue(meanX, metricCol.format) },
            { label: `Mean ${secondCol.label}`, value: formatMetricValue(meanY, secondCol.format) },
          ],
          supportingRows: [],
          recommendedChart: validateChartSpec(
            {
              chartType: 'bar',
              title: `${secondCol.label} by Category`,
              categoryKey: plan.groupByKey,
              metricKey: secondCol.sourceKey,
              aggregation: secondCol.aggregation,
              limit: 8,
            },
            mappings
          ),
          providerLabel,
        };
      }
    }
  }

  // 4. Grouped ranking (rank_top or rank_bottom)
  if ((plan.intent === 'rank_top' || plan.intent === 'rank_bottom') && plan.groupByKey) {
    const groupCol = byKey.get(plan.groupByKey);
    const allGroups = aggregateBarData(rows, {
      categoryKey: plan.groupByKey,
      metricKey: plan.metricKey,
      aggregation: plan.aggregation,
      limit: 500,
    });

    if (allGroups.length > 0) {
      const sorted =
        plan.intent === 'rank_bottom'
          ? [...allGroups].sort((a, b) => a.value - b.value)
          : allGroups;
      const sliced = sorted.slice(0, plan.limit);
      const leader = sliced[0];
      const total = allGroups.reduce((acc, item) => acc + Math.max(0, item.value), 0);
      const leaderShare = total > 0 ? (leader.value / total) * 100 : 0;

      const listSummary = sliced
        .map(
          (item, i) =>
            `${i + 1}. ${item.name} (${formatMetricValue(item.value, metricFormat)})`
        )
        .join(', ');

      const chart = validateChartSpec(
        {
          chartType: sliced.length <= 6 && plan.aggregation === 'sum' && plan.intent === 'rank_top' ? 'bar' : 'bar',
          title: `${plan.intent === 'rank_bottom' ? 'Lowest' : 'Top'} ${sliced.length} ${groupCol?.label ?? plan.groupByKey} by ${metricLabel}`,
          categoryKey: plan.groupByKey,
          metricKey: plan.metricKey,
          aggregation: plan.aggregation,
          limit: Math.max(sliced.length, 6),
        },
        mappings
      );

      return {
        question,
        plan,
        answer: `${
          plan.intent === 'rank_bottom' ? 'Lowest' : 'Highest'
        } ${groupCol?.label ?? plan.groupByKey} by ${plan.aggregation.toUpperCase()}(${metricLabel}) is **${leader.name}** at ${formatMetricValue(
          leader.value,
          metricFormat
        )}${
          plan.aggregation === 'sum' && total > 0 && plan.intent === 'rank_top'
            ? ` (${leaderShare.toFixed(1)}% of total)`
            : ''
        }. Ranking: ${listSummary}.`,
        calculationTrace: `Grouped ${rows.length.toLocaleString()} rows by "${groupCol?.label ?? plan.groupByKey}" (${allGroups.length} unique groups) · ${plan.aggregation.toUpperCase()}(${metricLabel})`,
        headlineStats: [
          { label: `#1 ${leader.name}`, value: formatMetricValue(leader.value, metricFormat) },
          { label: 'Groups Found', value: String(allGroups.length) },
          { label: 'Rows Analyzed', value: rows.length.toLocaleString() },
        ],
        supportingRows: sliced.map((item) => ({
          label: item.name,
          valueFormatted: formatMetricValue(item.value, metricFormat),
          rawValue: item.value,
          count: item.count,
        })),
        recommendedChart: chart,
        providerLabel,
      };
    }
  }

  // 5. Overall aggregate / summary
  const nums: number[] = [];
  if (metricCol) {
    for (const r of rows) {
      const v = parseNumericValue(r[metricCol.sourceKey]);
      if (v !== null) nums.push(v);
    }
  }

  const primaryValue = aggregateValues(nums, plan.aggregation, rows.length);
  const sumVal = aggregateValues(nums, 'sum', rows.length);
  const avgVal = aggregateValues(nums, 'avg', rows.length);
  const minVal = aggregateValues(nums, 'min', rows.length);
  const maxVal = aggregateValues(nums, 'max', rows.length);

  const defaultCat = mappings.find((m) => m.role === 'category');
  const chart = defaultCat
    ? validateChartSpec(
        {
          chartType: 'bar',
          title: `${metricLabel} by ${defaultCat.label}`,
          categoryKey: defaultCat.sourceKey,
          metricKey: plan.metricKey,
          aggregation: plan.aggregation,
          limit: 8,
        },
        mappings
      )
    : null;

  return {
    question,
    plan,
    answer:
      plan.metricKey === '__count__'
        ? `There are ${rows.length.toLocaleString()} matching records in the current dataset slice.`
        : `Across ${nums.length.toLocaleString()} valid ${metricLabel} values (${rows.length.toLocaleString()} records), ${plan.aggregation.toUpperCase()} is ${formatMetricValue(
            primaryValue,
            metricFormat
          )} (Total: ${formatMetricValue(sumVal, metricFormat)}, Average: ${formatMetricValue(
            avgVal,
            metricFormat
          )}, Min: ${formatMetricValue(minVal, metricFormat)}, Max: ${formatMetricValue(
            maxVal,
            metricFormat
          )}).`,
    calculationTrace: `Computed ${plan.aggregation.toUpperCase()}(${metricLabel}) across ${nums.length.toLocaleString()} valid numeric values from ${rows.length.toLocaleString()} rows.`,
    headlineStats:
      plan.metricKey === '__count__'
        ? [{ label: 'Matching Records', value: rows.length.toLocaleString() }]
        : [
            { label: `${plan.aggregation.toUpperCase()}`, value: formatMetricValue(primaryValue, metricFormat) },
            { label: 'Average', value: formatMetricValue(avgVal, metricFormat) },
            { label: 'Range', value: `${formatMetricValue(minVal, metricFormat, true)}–${formatMetricValue(maxVal, metricFormat, true)}` },
          ],
    supportingRows: [],
    recommendedChart: chart,
    providerLabel,
  };
}

export function chartSpecToPinnedWidget(spec: ValidatedChartSpec): PinnedChartWidget {
  return {
    id: crypto.randomUUID(),
    title: spec.title,
    chartType: spec.chartType,
    categoryKey: spec.categoryKey,
    dateKey: spec.dateKey,
    metricKey: spec.metricKey,
    aggregation: spec.aggregation,
    granularity: spec.granularity,
    limit: spec.limit,
    createdAt: Date.now(),
  };
}
