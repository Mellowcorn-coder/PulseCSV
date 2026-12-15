import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  Loader2,
  Pin,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  chartSpecToPinnedWidget,
  type AiAnalysisResult,
  type ValidatedChartSpec,
} from '@/engine/aiQueryPlanner';
import { aggregateBarData, aggregateLineData } from '@/engine/queryEngine';
import { cn, formatMetricValue } from '@/lib/utils';
import {
  loadAiSettings,
  runAiAnalysis,
  saveAiSettings,
  type AiProviderMode,
  type AiSettings,
} from '@/services/aiAdapter';
import type { ColumnFormat, ColumnMapping, CsvRow, PinnedChartWidget } from '@/types/dataset';

interface ChatTurn {
  id: string;
  question: string;
  result?: AiAnalysisResult;
  notice?: string;
  error?: string;
  isLoading?: boolean;
}

interface AiAssistantDrawerProps {
  open: boolean;
  datasetId: string;
  datasetName: string;
  allRows: CsvRow[];
  filteredRows: CsvRow[];
  filtersActive: boolean;
  mappings: ColumnMapping[];
  suggestedQuestions: string[];
  queuedQuestion: string | null;
  onConsumeQueuedQuestion: () => void;
  onClose: () => void;
  onPinChart: (widget: PinnedChartWidget) => void;
}

function InlineChartPreview({
  spec,
  rows,
  mappings,
}: {
  spec: ValidatedChartSpec;
  rows: CsvRow[];
  mappings: ColumnMapping[];
}) {
  const metricCol = mappings.find((m) => m.sourceKey === spec.metricKey);
  const valueFormat: ColumnFormat =
    spec.metricKey === '__count__' || spec.aggregation === 'count'
      ? 'number'
      : (metricCol?.format ?? 'number');

  const barData = useMemo(() => {
    if (spec.chartType === 'line' || !spec.categoryKey) return [];
    return aggregateBarData(rows, {
      categoryKey: spec.categoryKey,
      metricKey: spec.metricKey,
      aggregation: spec.aggregation,
      limit: spec.limit ?? 8,
    });
  }, [spec, rows]);

  const lineData = useMemo(() => {
    if (spec.chartType !== 'line' || !spec.dateKey) return [];
    return aggregateLineData(rows, {
      dateKey: spec.dateKey,
      metricKey: spec.metricKey,
      aggregation: spec.aggregation,
      granularity: spec.granularity ?? 'month',
    });
  }, [spec, rows]);

  return (
    <div className="h-[155px] w-full pt-2">
      <ResponsiveContainer width="100%" height="100%">
        {spec.chartType === 'line' ? (
          <AreaChart data={lineData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={46}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
            />
            <Tooltip
              formatter={(v: number) => [formatMetricValue(v, valueFormat), metricCol?.label ?? 'Value']}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--chart-1)"
              strokeWidth={2}
              fill="var(--chart-1)"
              fillOpacity={0.15}
            />
          </AreaChart>
        ) : (
          <BarChart data={barData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              tickFormatter={(v: string) => (v.length > 10 ? `${v.slice(0, 9)}…` : v)}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={46}
              tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
              tickFormatter={(v: number) => formatMetricValue(v, valueFormat, true)}
            />
            <Tooltip
              formatter={(v: number) => [formatMetricValue(v, valueFormat), metricCol?.label ?? 'Value']}
            />
            <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={32} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function AiAssistantDrawer({
  open,
  datasetId,
  datasetName,
  allRows,
  filteredRows,
  filtersActive,
  mappings,
  suggestedQuestions,
  queuedQuestion,
  onConsumeQueuedQuestion,
  onClose,
  onPinChart,
}: AiAssistantDrawerProps) {
  const [input, setInput] = useState('');
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const [pinnedIds, setPinnedIds] = useState<Record<string, boolean>>({});

  // Reset conversation cleanly when dataset changes
  useEffect(() => {
    setTurns([]);
    setPinnedIds({});
  }, [datasetId]);

  const activeRows = scope === 'filtered' && filtersActive ? filteredRows : allRows;

  const submitQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question) return;

    const turnId = crypto.randomUUID();
    setInput('');
    setTurns((prev) => [...prev, { id: turnId, question, isLoading: true }]);

    try {
      const { result, notice } = await runAiAnalysis({
        question,
        rows: activeRows,
        mappings,
        settings,
      });
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, result, notice, isLoading: false } : t
        )
      );
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                isLoading: false,
                error: err instanceof Error ? err.message : 'Unable to analyze question.',
              }
            : t
        )
      );
    }
  };

  useEffect(() => {
    if (open && queuedQuestion) {
      const q = queuedQuestion;
      onConsumeQueuedQuestion();
      void submitQuestion(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, queuedQuestion]);

  const updateSettings = (patch: Partial<AiSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveAiSettings(next);
  };

  if (!open) return null;

  const modeBadgeLabel: Record<AiProviderMode, string> = {
    local: 'Local Engine',
    ollama: `Ollama (${settings.ollamaModel})`,
    proxy: 'Cloud / Proxy LLM',
  };

  return (
    <>
      {/* Backdrop on < xl */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] xl:hidden"
        onClick={onClose}
      />

      <aside className="fixed inset-y-0 right-0 z-50 flex w-full sm:w-[430px] flex-col border-l bg-card shadow-2xl xl:static xl:z-auto xl:h-[calc(100vh-3.5rem)] xl:sticky xl:top-14 xl:shadow-none shrink-0">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-500 shrink-0" />
              <h2 className="text-sm font-semibold truncate">AI Data Analyst</h2>
              <Badge variant="outline" className="text-[10px] shrink-0">
                {modeBadgeLabel[settings.mode]}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
              {datasetName} · Deterministic calculations
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {turns.length > 0 && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground"
                onClick={() => setTurns([])}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  title="AI Provider Settings"
                  aria-label="AI Provider Settings"
                >
                  <Settings2 className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold">AI Query Planner Mode</div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Numerical calculations always run locally. External modes send schema metadata only—never raw CSV rows.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium">Provider</label>
                  <Select
                    value={settings.mode}
                    onValueChange={(v) => updateSettings({ mode: v as AiProviderMode })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="local">Local Deterministic Engine (Default)</SelectItem>
                      <SelectItem value="ollama">Ollama (Localhost LLM)</SelectItem>
                      <SelectItem value="proxy">Serverless / Local AI Proxy</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {settings.mode === 'ollama' && (
                  <div className="space-y-2 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">Ollama URL</label>
                      <Input
                        value={settings.ollamaUrl}
                        onChange={(e) => updateSettings({ ollamaUrl: e.target.value })}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">Model Name</label>
                      <Input
                        value={settings.ollamaModel}
                        onChange={(e) => updateSettings({ ollamaModel: e.target.value })}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                {settings.mode === 'proxy' && (
                  <div className="space-y-2 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">
                        Proxy Endpoint (blank = same-origin /api/ai/plan)
                      </label>
                      <Input
                        value={settings.proxyUrl}
                        onChange={(e) => updateSettings({ proxyUrl: e.target.value })}
                        placeholder="/api/ai/plan (same-origin)"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Uses Vercel Serverless Function (<code className="font-mono">/api/ai/plan</code>) in production, or <code className="font-mono">http://127.0.0.1:8787</code> with local <code className="font-mono">npm run dev:ai</code>.
                    </p>
                  </div>
                )}
              </PopoverContent>
            </Popover>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              onClick={onClose}
              aria-label="Close AI Analyst"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Scope bar */}
        <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
          <span className="text-muted-foreground">Query Scope</span>
          <div className="inline-flex rounded-md border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setScope('filtered')}
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                scope === 'filtered'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Active View ({filteredRows.length.toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={cn(
                'rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                scope === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Full CSV ({allRows.length.toLocaleString()})
            </button>
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {turns.length === 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/25 p-3.5 text-xs text-muted-foreground leading-relaxed">
                Ask questions about rankings, averages, trends, correlations, or anomalies. Every calculation runs deterministically on your active dataset.
              </div>

              {suggestedQuestions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Suggested for this dataset
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {suggestedQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void submitQuestion(q)}
                        className="rounded-lg border bg-card px-3 py-2 text-left text-xs text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            turns.map((turn) => (
              <div key={turn.id} className="space-y-2.5">
                {/* User bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl bg-primary px-3.5 py-2 text-xs text-primary-foreground">
                    {turn.question}
                  </div>
                </div>

                {/* Assistant response */}
                {turn.isLoading ? (
                  <div className="flex items-center gap-2 rounded-xl border bg-muted/30 px-3.5 py-3 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Computing verified answer…
                  </div>
                ) : turn.error ? (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                    {turn.error}
                  </div>
                ) : (
                  turn.result && (
                    <div className="rounded-xl border bg-muted/20 p-3.5 space-y-3">
                      {turn.notice && (
                        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                          {turn.notice}
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-foreground">
                        {turn.result.answer}
                      </p>

                      {turn.result.headlineStats.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                          {turn.result.headlineStats.map((stat) => (
                            <div
                              key={stat.label}
                              className="rounded-lg border bg-card px-2.5 py-2"
                            >
                              <div className="text-[10px] text-muted-foreground truncate">
                                {stat.label}
                              </div>
                              <div className="mt-0.5 text-xs font-semibold tabular-nums truncate">
                                {stat.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {turn.result.supportingRows.length > 0 && (
                        <div className="rounded-lg border bg-card overflow-hidden">
                          <table className="w-full text-left text-[11px]">
                            <thead className="border-b bg-muted/50 text-muted-foreground">
                              <tr>
                                <th className="px-2.5 py-1.5 font-medium">Segment</th>
                                <th className="px-2.5 py-1.5 font-medium text-right">Value</th>
                                <th className="px-2.5 py-1.5 font-medium text-right">Rows</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {turn.result.supportingRows.slice(0, 6).map((row) => (
                                <tr key={row.label}>
                                  <td className="px-2.5 py-1.5 truncate max-w-[150px]">
                                    {row.label}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-medium">
                                    {row.valueFormatted}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-muted-foreground">
                                    {row.count.toLocaleString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {turn.result.recommendedChart && (
                        <div className="rounded-lg border bg-card p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold truncate">
                              {turn.result.recommendedChart.title}
                            </span>
                            <Button
                              variant={pinnedIds[turn.id] ? 'secondary' : 'outline'}
                              size="sm"
                              disabled={Boolean(pinnedIds[turn.id])}
                              onClick={() => {
                                if (!turn.result?.recommendedChart) return;
                                onPinChart(
                                  chartSpecToPinnedWidget(turn.result.recommendedChart)
                                );
                                setPinnedIds((prev) => ({ ...prev, [turn.id]: true }));
                              }}
                              className="h-6 px-2 text-[10px] gap-1 shrink-0"
                            >
                              <Pin className="h-3 w-3" />
                              {pinnedIds[turn.id] ? 'Pinned' : 'Pin to Dashboard'}
                            </Button>
                          </div>
                          <InlineChartPreview
                            spec={turn.result.recommendedChart}
                            rows={activeRows}
                            mappings={mappings}
                          />
                        </div>
                      )}

                      <div className="flex items-start gap-1.5 border-t pt-2 text-[10px] text-muted-foreground">
                        <Calculator className="h-3 w-3 shrink-0 mt-0.5" />
                        <span>{turn.result.calculationTrace}</span>
                      </div>
                    </div>
                  )
                )}
              </div>
            ))
          )}
        </div>

        {/* Input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(input);
          }}
          className="border-t p-3 flex items-center gap-2 bg-card"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about this CSV..."
            className="h-9 text-xs"
          />
          <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={!input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </aside>
    </>
  );
}
