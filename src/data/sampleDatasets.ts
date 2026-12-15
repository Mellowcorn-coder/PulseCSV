import type { CsvRow, DatasetRecord } from '@/types/dataset';
import { inferColumnMappings } from '@/engine/csvInference';

function createSaasRevenueRows(): CsvRow[] {
  const plans = [
    { name: 'Starter', baseMrr: 49, seatsBase: 3 },
    { name: 'Growth', baseMrr: 199, seatsBase: 12 },
    { name: 'Business', baseMrr: 499, seatsBase: 28 },
    { name: 'Enterprise', baseMrr: 1450, seatsBase: 75 },
  ];
  const regions = ['North America', 'Europe', 'Asia Pacific', 'Latin America'];
  const channels = ['Organic Search', 'Product-Led', 'Partner Referral', 'Outbound Sales'];
  const statuses = ['Active', 'Active', 'Active', 'Active', 'Trialing', 'Past Due'];
  const companies = [
    'Acme Cloud',
    'Northstar Labs',
    'Veloce Systems',
    'Kestrel Data',
    'Lumen Health',
    'Strata Logistics',
    'Cobalt AI',
    'Harbor Pay',
    'Boreal Ops',
    'Summit Robotics',
    'Solstice Retail',
    'Meridian Bio',
  ];

  const rows: CsvRow[] = [];
  // Deterministic pseudo-random generator so sample data is stable across loads
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const monthOffset = Math.floor(i / 20); // 12 months
    const day = 1 + Math.floor(nextRand() * 27);
    const monthIndex = monthOffset % 12;
    const dateStr = `2026-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const plan = plans[Math.floor(nextRand() * plans.length)];
    const region = regions[Math.floor(nextRand() * regions.length)];
    const channel = channels[Math.floor(nextRand() * channels.length)];
    const status = statuses[Math.floor(nextRand() * statuses.length)];
    const company = `${companies[i % companies.length]} #${100 + i}`;

    const growthFactor = 1 + monthIndex * 0.045;
    const seats = Math.max(1, Math.round(plan.seatsBase * (0.7 + nextRand() * 0.8)));
    const discountPct = nextRand() > 0.72 ? Math.round(5 + nextRand() * 15) : 0;
    const grossMrr = plan.baseMrr * growthFactor * (0.85 + nextRand() * 0.55);
    const netMrr = Math.round(grossMrr * (1 - discountPct / 100));

    rows.push({
      order_id: `ORD-${10400 + i}`,
      order_date: dateStr,
      customer: company,
      plan_tier: plan.name,
      region,
      acquisition_channel: channel,
      mrr_usd: `$${netMrr.toLocaleString('en-US')}`,
      seats: String(seats),
      discount_pct: `${discountPct}%`,
      status,
    });
  }

  return rows;
}

function createEcommerceRows(): CsvRow[] {
  const categories = ['Electronics', 'Home & Office', 'Apparel', 'Accessories', 'Fitness'];
  const paymentMethods = ['Credit Card', 'Apple Pay', 'PayPal', 'Shop Pay'];
  const countries = ['United States', 'Canada', 'United Kingdom', 'Germany', 'Japan'];
  const fulfillments = ['Delivered', 'Delivered', 'Delivered', 'In Transit', 'Returned'];

  const rows: CsvRow[] = [];
  let seed = 8831;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 180; i++) {
    const monthIndex = Math.floor(i / 20); // 9 months
    const day = 1 + Math.floor(nextRand() * 27);
    const dateStr = `2026-${String((monthIndex % 12) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const category = categories[Math.floor(nextRand() * categories.length)];
    const payment = paymentMethods[Math.floor(nextRand() * paymentMethods.length)];
    const country = countries[Math.floor(nextRand() * countries.length)];
    const fulfillment = fulfillments[Math.floor(nextRand() * fulfillments.length)];

    const units = 1 + Math.floor(nextRand() * 5);
    const unitPrice =
      category === 'Electronics'
        ? 240
        : category === 'Home & Office'
          ? 165
          : category === 'Fitness'
            ? 120
            : 58;
    const revenue = Math.round(units * unitPrice * (0.8 + nextRand() * 0.6));
    const shipping = Number((5.5 + nextRand() * 14).toFixed(2));

    rows.push({
      transaction_id: `TX-${50000 + i}`,
      purchase_date: dateStr,
      product_category: category,
      payment_method: payment,
      country,
      revenue: `$${revenue.toLocaleString('en-US')}`,
      units_sold: String(units),
      shipping_cost: `$${shipping.toFixed(2)}`,
      fulfillment_status: fulfillment,
    });
  }

  return rows;
}

export function getBuiltInSampleDatasets(): DatasetRecord[] {
  const saasRows = createSaasRevenueRows();
  const saasHeaders = Object.keys(saasRows[0]);

  const ecomRows = createEcommerceRows();
  const ecomHeaders = Object.keys(ecomRows[0]);

  const now = Date.now();

  return [
    {
      id: 'sample-saas-revenue',
      name: 'SaaS Revenue & Subscriptions',
      fileName: 'saas_subscriptions_2026.csv',
      fileSize: 28_450,
      delimiter: ',',
      hasHeader: true,
      createdAt: now - 1000,
      updatedAt: now,
      isSample: true,
      description: '240 subscription billing records across plan tiers, regions, and channels.',
      rowCount: saasRows.length,
      headers: saasHeaders,
      mappings: inferColumnMappings(saasHeaders, saasRows),
      rows: saasRows,
    },
    {
      id: 'sample-ecommerce-orders',
      name: 'E-Commerce Store Orders',
      fileName: 'ecommerce_orders_2026.csv',
      fileSize: 19_200,
      delimiter: ',',
      hasHeader: true,
      createdAt: now - 2000,
      updatedAt: now - 1000,
      isSample: true,
      description: '180 retail transactions across categories, countries, and fulfillment states.',
      rowCount: ecomRows.length,
      headers: ecomHeaders,
      mappings: inferColumnMappings(ecomHeaders, ecomRows),
      rows: ecomRows,
    },
  ];
}
