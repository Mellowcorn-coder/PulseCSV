import { Activity, BarChart3, Layers, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { KpiCardData } from '@/engine/queryEngine';
import { formatMetricValue } from '@/lib/utils';

interface KpiCardsProps {
  kpis: KpiCardData[];
}

const ICONS = [Layers, TrendingUp, BarChart3, Activity];

export function KpiCards({ kpis }: KpiCardsProps) {
  if (kpis.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {kpis.map((kpi, idx) => {
        const Icon = ICONS[idx % ICONS.length];
        return (
          <Card key={kpi.id} className="relative overflow-hidden transition-shadow hover:shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground truncate">
                  {kpi.title}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
                    {kpi.badgeText}
                  </Badge>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                </div>
              </div>

              <div className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {formatMetricValue(kpi.value, kpi.format)}
              </div>
              <p className="mt-1 text-xs text-muted-foreground truncate">{kpi.subtitle}</p>

              <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-xs">
                <span className="text-muted-foreground truncate">{kpi.secondaryLabel}</span>
                <span className="font-semibold text-foreground tabular-nums shrink-0">
                  {kpi.secondaryValue}
                </span>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
