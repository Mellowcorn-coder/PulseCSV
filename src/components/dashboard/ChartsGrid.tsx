import type {
  ColumnMapping,
  CrossFilter,
  CsvRow,
  DashboardViewConfigs,
} from '@/types/dataset';
import { BarChartCard } from './BarChartCard';
import { DonutChartCard } from './DonutChartCard';
import { LineChartCard } from './LineChartCard';

interface ChartsGridProps {
  rows: CsvRow[];
  mappings: ColumnMapping[];
  configs: DashboardViewConfigs;
  crossFilter: CrossFilter | null;
  onConfigsChange: (next: DashboardViewConfigs) => void;
  onToggleCrossFilter: (next: CrossFilter) => void;
}

export function ChartsGrid({
  rows,
  mappings,
  configs,
  crossFilter,
  onConfigsChange,
  onToggleCrossFilter,
}: ChartsGridProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-7">
        <LineChartCard
          rows={rows}
          mappings={mappings}
          config={configs.line}
          onConfigChange={(line) => onConfigsChange({ ...configs, line })}
        />
      </div>

      <div className="lg:col-span-5">
        <DonutChartCard
          rows={rows}
          mappings={mappings}
          config={configs.donut}
          crossFilter={crossFilter}
          onConfigChange={(donut) => onConfigsChange({ ...configs, donut })}
          onToggleCrossFilter={onToggleCrossFilter}
        />
      </div>

      <div className="lg:col-span-12">
        <BarChartCard
          rows={rows}
          mappings={mappings}
          config={configs.bar}
          crossFilter={crossFilter}
          onConfigChange={(bar) => onConfigsChange({ ...configs, bar })}
          onToggleCrossFilter={onToggleCrossFilter}
        />
      </div>
    </div>
  );
}
