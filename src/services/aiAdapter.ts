import type { ColumnMapping, CsvRow } from '@/types/dataset';
import {
  executeQueryPlan,
  planQuestionDeterministically,
  type AiAnalysisResult,
  type AiQueryPlan,
} from '@/engine/aiQueryPlanner';

export type AiProviderMode = 'local' | 'ollama' | 'proxy';

export interface AiSettings {
  mode: AiProviderMode;
  ollamaUrl: string;
  ollamaModel: string;
  proxyUrl: string;
}

const AI_SETTINGS_STORAGE_KEY = 'pulsecsv-ai-settings';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  mode: 'local',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.2',
  proxyUrl: '',
};

export function loadAiSettings(): AiSettings {
  try {
    const raw = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const savedProxy = parsed.proxyUrl ?? DEFAULT_AI_SETTINGS.proxyUrl;
    // Avoid stale localhost proxy URLs when deployed over HTTPS
    const normalizedProxy =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      /^http:\/\/(localhost|127\.0\.0\.1)/i.test(savedProxy)
        ? ''
        : savedProxy;

    return {
      mode: parsed.mode === 'ollama' || parsed.mode === 'proxy' ? parsed.mode : 'local',
      ollamaUrl: parsed.ollamaUrl || DEFAULT_AI_SETTINGS.ollamaUrl,
      ollamaModel: parsed.ollamaModel || DEFAULT_AI_SETTINGS.ollamaModel,
      proxyUrl: normalizedProxy,
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Strictly sends schema metadata only (column names, roles, format, uniqueCount)
 * — NEVER raw CSV rows — when invoking Ollama or the optional local .env proxy.
 */
function buildSchemaOnlyPayload(mappings: ColumnMapping[], rowCount: number) {
  return {
    rowCount,
    columns: mappings
      .filter((m) => m.role !== 'ignore')
      .map((m) => ({
        key: m.sourceKey,
        label: m.label,
        role: m.role,
        format: m.format,
        defaultAggregation: m.aggregation,
        uniqueCount: m.uniqueCount,
      })),
  };
}

function buildPlannerSystemPrompt(schemaPayload: ReturnType<typeof buildSchemaOnlyPayload>): string {
  return [
    'You are a CSV analytics query planner. Given a user question and dataset schema (no raw rows), output ONLY valid JSON matching:',
    '{"intent":"aggregate|rank_top|rank_bottom|trend|anomaly|correlation|summary","metricKey":"<columnKey or __count__>","aggregation":"sum|avg|min|max|count","groupByKey":"<optional category/label columnKey>","dateKey":"<optional date columnKey>","secondMetricKey":"<optional second metricKey>","granularity":"day|week|month","limit":5}',
    'Use ONLY exact column keys from the schema below. Never invent numbers.',
    `Schema: ${JSON.stringify(schemaPayload)}`,
  ].join('\n');
}

function extractJsonObject(text: string): Partial<AiQueryPlan> | null {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    return JSON.parse(match[0]) as Partial<AiQueryPlan>;
  } catch {
    return null;
  }
}

async function planViaOllama(
  question: string,
  mappings: ColumnMapping[],
  rowCount: number,
  settings: AiSettings
): Promise<Partial<AiQueryPlan>> {
  const schemaPayload = buildSchemaOnlyPayload(mappings, rowCount);
  const res = await fetch(`${settings.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaModel,
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: buildPlannerSystemPrompt(schemaPayload) },
        { role: 'user', content: question },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  const parsed = extractJsonObject(data.message?.content ?? '');
  if (!parsed) {
    throw new Error('Ollama returned invalid query plan JSON');
  }
  return parsed;
}

async function planViaProxy(
  question: string,
  mappings: ColumnMapping[],
  rowCount: number,
  settings: AiSettings
): Promise<{ plan: Partial<AiQueryPlan>; providerName?: string }> {
  const schemaPayload = buildSchemaOnlyPayload(mappings, rowCount);
  const baseUrl = settings.proxyUrl.trim().replace(/\/$/, '');
  const endpoint = baseUrl ? `${baseUrl}/api/ai/plan` : '/api/ai/plan';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, schema: schemaPayload }),
  });

  if (!res.ok) {
    let message = `AI backend returned HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) message = errJson.error;
    } catch {
      const errBody = await res.text().catch(() => '');
      if (errBody) message = errBody;
    }
    throw new Error(message);
  }

  const data = (await res.json()) as { plan?: Partial<AiQueryPlan>; provider?: string };
  if (!data.plan) {
    throw new Error('AI backend did not return a query plan');
  }
  return { plan: data.plan, providerName: data.provider };
}

export async function runAiAnalysis(params: {
  question: string;
  rows: CsvRow[];
  mappings: ColumnMapping[];
  settings: AiSettings;
}): Promise<{ result: AiAnalysisResult; notice?: string }> {
  const { question, rows, mappings, settings } = params;

  if (settings.mode === 'ollama') {
    try {
      const planned = await planViaOllama(question, mappings, rows.length, settings);
      return {
        result: executeQueryPlan(
          question,
          planned,
          rows,
          mappings,
          `Ollama (${settings.ollamaModel}) + Deterministic Engine`
        ),
      };
    } catch (err) {
      const fallbackPlan = planQuestionDeterministically(question, mappings);
      return {
        result: executeQueryPlan(
          question,
          fallbackPlan,
          rows,
          mappings,
          'Local Deterministic Engine (Ollama Fallback)'
        ),
        notice: `Ollama unreachable (${err instanceof Error ? err.message : 'connection error'}). Answered using the local deterministic engine.`,
      };
    }
  }

  if (settings.mode === 'proxy') {
    try {
      const { plan, providerName } = await planViaProxy(
        question,
        mappings,
        rows.length,
        settings
      );
      return {
        result: executeQueryPlan(
          question,
          plan,
          rows,
          mappings,
          `${providerName ?? 'Local Proxy LLM'} + Deterministic Engine`
        ),
      };
    } catch (err) {
      const fallbackPlan = planQuestionDeterministically(question, mappings);
      return {
        result: executeQueryPlan(
          question,
          fallbackPlan,
          rows,
          mappings,
          'Local Deterministic Engine (Proxy Fallback)'
        ),
        notice: `Local AI proxy unavailable (${err instanceof Error ? err.message : 'connection error'}). Answered using the local deterministic engine.`,
      };
    }
  }

  const localPlan = planQuestionDeterministically(question, mappings);
  return {
    result: executeQueryPlan(
      question,
      localPlan,
      rows,
      mappings,
      'Local Deterministic Engine'
    ),
  };
}
