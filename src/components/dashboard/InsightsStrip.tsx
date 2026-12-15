import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Filter,
  LayoutTemplate,
  Lightbulb,
  MessageSquare,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { AutomatedInsight } from '@/engine/analyticsInsights';

interface InsightsStripProps {
  insights: AutomatedInsight[];
  suggestedQuestions: string[];
  onFilterByHint: (columnKey: string, value: string) => void;
  onAskQuestion: (question: string) => void;
  onOpenBlueprint: () => void;
}

export function InsightsStrip({
  insights,
  suggestedQuestions,
  onFilterByHint,
  onAskQuestion,
  onOpenBlueprint,
}: InsightsStripProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (insights.length === 0 && suggestedQuestions.length === 0) return null;

  return (
    <Card>
      <CardHeader className="py-3.5 px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            <CardTitle className="text-sm">Automated Insights</CardTitle>
            <Badge variant="outline" className="text-[10px]">
              Verified from data
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBlueprint}
              className="h-7 text-xs gap-1.5"
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              Suggest Dashboard
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCollapsed((c) => !c)}
              className="h-7 px-2 text-xs text-muted-foreground"
            >
              {collapsed ? (
                <>
                  Expand <ChevronDown className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Collapse <ChevronUp className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className="pt-0 px-5 pb-4 space-y-3">
          {insights.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {insights.map((insight) => (
                <div
                  key={insight.id}
                  className="flex flex-col justify-between rounded-lg border bg-muted/25 p-3.5 space-y-2"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {insight.badge}
                      </Badge>
                      {insight.filterHint && (
                        <button
                          type="button"
                          onClick={() =>
                            onFilterByHint(
                              insight.filterHint!.columnKey,
                              insight.filterHint!.value
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <Filter className="h-3 w-3" />
                          Filter
                        </button>
                      )}
                    </div>
                    <h4 className="text-xs font-semibold text-foreground leading-snug">
                      {insight.title}
                    </h4>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {insight.summary}
                    </p>
                  </div>
                  <div className="border-t pt-2 text-[10px] text-muted-foreground tabular-nums">
                    {insight.evidence}
                  </div>
                </div>
              ))}
            </div>
          )}

          {suggestedQuestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground mr-1">
                <MessageSquare className="h-3 w-3" />
                Quick questions:
              </span>
              {suggestedQuestions.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onAskQuestion(q)}
                  className="rounded-full border bg-card px-2.5 py-1 text-[11px] text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
