import {
  Download,
  GitBranch,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ThemeMode } from '@/hooks/useTheme';
import type { DatasetRecord, DatasetSummary } from '@/types/dataset';
import type { ActiveView } from './AppSidebar';

interface TopHeaderProps {
  datasets: DatasetSummary[];
  activeDataset: DatasetRecord | null;
  activeView: ActiveView;
  filteredCount: number;
  filtersActive: boolean;
  sidebarCollapsed: boolean;
  aiOpen: boolean;
  theme: ThemeMode;
  onToggleSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onSelectDataset: (id: string) => void;
  onSelectView: (view: ActiveView) => void;
  onToggleAi: () => void;
  onOpenImport: () => void;
  onExportCsv: () => void;
  onToggleTheme: () => void;
}

const VIEW_LABEL: Record<ActiveView, string> = {
  overview: 'Dashboard Overview',
  quality: 'Data Quality',
  table: 'Data Table',
  mapping: 'Field Mapping',
};

export function TopHeader({
  datasets,
  activeDataset,
  activeView,
  filteredCount,
  filtersActive,
  sidebarCollapsed,
  aiOpen,
  theme,
  onToggleSidebar,
  onOpenMobileSidebar,
  onSelectDataset,
  onSelectView,
  onToggleAi,
  onOpenImport,
  onExportCsv,
  onToggleTheme,
}: TopHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b bg-background/85 px-3 sm:px-6 backdrop-blur-md">
      <div className="flex flex-1 items-center gap-2 min-w-0">
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenMobileSidebar}
          className="lg:hidden h-8 w-8"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="hidden lg:inline-flex h-8 w-8 text-muted-foreground"
          aria-label="Toggle sidebar"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </Button>

        <div className="h-4 w-px bg-border hidden sm:block" />

        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span className="font-medium text-muted-foreground hidden sm:inline">
            {VIEW_LABEL[activeView]}
          </span>
          {activeDataset && (
            <>
              <span className="text-muted-foreground/60 hidden sm:inline">/</span>
              <Select value={activeDataset.id} onValueChange={onSelectDataset}>
                <SelectTrigger className="w-full max-w-[145px] sm:w-[215px] sm:max-w-none h-8 font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {datasets.map((ds) => (
                    <SelectItem key={ds.id} value={ds.id}>
                      {ds.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {activeDataset && activeView !== 'mapping' && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onSelectView('mapping')}
            className="hidden xl:inline-flex h-8 text-xs gap-1.5"
          >
            <GitBranch className="h-3.5 w-3.5" />
            Mapping
          </Button>
        )}

        {activeDataset && (
          <Button
            variant="outline"
            size="sm"
            onClick={onExportCsv}
            disabled={filteredCount === 0}
            className="hidden sm:inline-flex h-8 text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            Export{filtersActive ? ` (${filteredCount.toLocaleString()})` : ' CSV'}
          </Button>
        )}

        {activeDataset && (
          <Button
            variant={aiOpen ? 'secondary' : 'outline'}
            size="sm"
            onClick={onToggleAi}
            className="h-8 text-xs gap-1.5 px-2.5 sm:px-3"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-500 shrink-0" />
            <span className="hidden sm:inline">AI Analyst</span>
            <span className="sm:hidden">AI</span>
          </Button>
        )}

        <Button size="sm" onClick={onOpenImport} className="h-8 text-xs gap-1.5 px-2.5 sm:px-3">
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Import CSV</span>
          <span className="sm:hidden">Import</span>
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleTheme}
          className="h-8 w-8 text-muted-foreground"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>
    </header>
  );
}
