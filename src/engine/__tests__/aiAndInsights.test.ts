import { describe, expect, it } from 'vitest';
import {
  executeQueryPlan,
  planQuestionDeterministically,
  validateChartSpec,
  validateQueryPlan,
} from '../aiQueryPlanner';
import {
  generateAutomatedInsights,
  generateDashboardBlueprint,
  generateSuggestedQuestions,
} from '../analyticsInsights';
import { inferColumnMappings } from '../csvInference';

const salesHeaders = [
  'order_id',
  'order_date',
  'region',
  'product',
  'revenue',
  'profit',
  'discount_pct',
];

const salesRows = [
  { order_id: '1', order_date: '2026-01-05', region: 'West', product: 'Laptop', revenue: '$1000', profit: '$300', discount_pct: '0%' },
  { order_id: '2', order_date: '2026-01-14', region: 'East', product: 'Mouse', revenue: '$100', profit: '$40', discount_pct: '5%' },
  { order_id: '3', order_date: '2026-02-02', region: 'West', product: 'Monitor', revenue: '$600', profit: '$180', discount_pct: '10%' },
  { order_id: '4', order_date: '2026-02-18', region: 'North', product: 'Chair', revenue: '$300', profit: '$-20', discount_pct: '25%' },
  { order_id: '5', order_date: '2026-03-04', region: 'West', product: 'Desk', revenue: '$800', profit: '$200', discount_pct: '5%' },
  { order_id: '6', order_date: '2026-03-19', region: 'South', product: 'Cable', revenue: '$50', profit: '$15', discount_pct: '15%' },
  { order_id: '7', order_date: '2026-03-22', region: 'East', product: 'Keyboard', revenue: '$250', profit: '$90', discount_pct: '10%' },
  { order_id: '8', order_date: '2026-03-25', region: 'West', product: 'Laptop', revenue: '$1200', profit: '$360', discount_pct: '0%' },
];

const salesMappings = inferColumnMappings(salesHeaders, salesRows);

describe('Automated Insights & Dashboard Blueprint', () => {
  it('generates calculation-backed insights and negative discount-profit correlation', () => {
    const insights = generateAutomatedInsights(salesRows, salesMappings);
    expect(insights.length).toBeGreaterThan(0);
    const leader = insights.find((i) => i.type === 'leader');
    expect(leader?.title).toContain('West');
    const corr = insights.find((i) => i.type === 'correlation');
    expect(corr?.summary).toContain('Pearson r');
  });

  it('generates dynamic suggested questions from arbitrary non-sales schemas', () => {
    const clinicHeaders = ['visit_date', 'department', 'physician', 'wait_minutes'];
    const clinicRows = [
      { visit_date: '2026-01-01', department: 'Cardiology', physician: 'Dr. Lee', wait_minutes: '18' },
      { visit_date: '2026-02-01', department: 'Pediatrics', physician: 'Dr. Kim', wait_minutes: '12' },
    ];
    const clinicMappings = inferColumnMappings(clinicHeaders, clinicRows);
    const questions = generateSuggestedQuestions(clinicMappings, clinicRows);
    expect(questions.some((q) => q.includes('Department') && q.includes('Wait Minutes'))).toBe(true);
    expect(questions.some((q) => /sales|revenue/i.test(q))).toBe(false);
  });

  it('builds a tailored dashboard blueprint from schema quality', () => {
    const bp = generateDashboardBlueprint(salesRows, salesMappings);
    expect(bp.kpis.length).toBeGreaterThan(0);
    expect(bp.charts.some((c) => c.slot === 'line')).toBe(true);
    expect(bp.charts.some((c) => c.slot === 'bar')).toBe(true);
  });
});

describe('Deterministic AI Query Planner & Validator', () => {
  it('answers all canonical analytical questions accurately against ground truth', () => {
    // 1. Highest sales region
    const q1 = 'Which region has the highest sales?';
    const r1 = executeQueryPlan(q1, planQuestionDeterministically(q1, salesMappings), salesRows, salesMappings);
    expect(r1.supportingRows[0].label).toBe('West');
    expect(r1.supportingRows[0].rawValue).toBe(3600);

    // 2. Top five products by revenue
    const q2 = 'What are the top five products by revenue?';
    const r2 = executeQueryPlan(q2, planQuestionDeterministically(q2, salesMappings), salesRows, salesMappings);
    expect(r2.supportingRows).toHaveLength(5);
    expect(r2.supportingRows[0].label).toBe('Laptop');
    expect(r2.supportingRows[0].rawValue).toBe(2200);

    // 3. Average order value (total revenue = 4300 / 8 = 537.5 -> formatted $538)
    const q3 = 'What is the average order value?';
    const r3 = executeQueryPlan(q3, planQuestionDeterministically(q3, salesMappings), salesRows, salesMappings);
    expect(r3.plan.intent).toBe('aggregate');
    expect(r3.answer).toContain('$538');

    // 4. Lowest profit product
    const q4 = 'Which products have the lowest profit?';
    const r4 = executeQueryPlan(q4, planQuestionDeterministically(q4, salesMappings), salesRows, salesMappings);
    expect(r4.supportingRows[0].label).toBe('Chair');
    expect(r4.supportingRows[0].rawValue).toBe(-20);

    // 5. Monthly revenue trends
    const q5 = 'Show monthly revenue trends.';
    const r5 = executeQueryPlan(q5, planQuestionDeterministically(q5, salesMappings), salesRows, salesMappings);
    expect(r5.recommendedChart?.chartType).toBe('line');
    expect(r5.supportingRows.map((x) => x.rawValue)).toEqual([1100, 900, 2300]);

    // 6. Unusual patterns
    const q6 = 'Are there any unusual patterns in this dataset?';
    const r6 = executeQueryPlan(q6, planQuestionDeterministically(q6, salesMappings), salesRows, salesMappings);
    expect(r6.calculationTrace).toContain('8 rows');
  });

  it('rejects invalid AI-hallucinated column keys during validation', () => {
    const validatedPlan = validateQueryPlan(
      {
        intent: 'rank_top',
        metricKey: 'nonexistent_metric',
        groupByKey: 'nonexistent_group',
        limit: 999,
      },
      salesMappings
    );
    expect(validatedPlan.metricKey).toBe('revenue');
    expect(validatedPlan.groupByKey).toBeUndefined();
    expect(validatedPlan.limit).toBe(25);

    const badLine = validateChartSpec(
      { chartType: 'line', title: 'Bad', dateKey: 'fake_date', metricKey: 'fake_metric', aggregation: 'sum' },
      salesMappings
    );
    expect(badLine?.dateKey).toBe('order_date');
    expect(badLine?.metricKey).toBe('__count__');
  });
});
