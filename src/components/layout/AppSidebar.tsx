import {
  Database,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ThemeMode } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import type { DatasetSummary } from '@/types/dataset';

export type ActiveView = 'overview' | 'table' | 'mapping' | 'quality';

interface AppSidebarProps {
  datasets: DatasetSummary[];
  activeDatasetId: string | null;
  activeView: ActiveView;
  qualityIssuesCount: number;
  collapsed: boolean;
  mobileOpen: boolean;
  theme: ThemeMode;
  onSelectView: (view: ActiveView) => void;
  onSelectDataset: (id: string) => void;
  onDeleteDataset: (id: string) => void;
  onOpenImport: () => void;
  onRestoreSamples: () => void;
  onToggleTheme: () => void;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'quality', label: 'Data Quality', icon: ShieldCheck },
  { id: 'table', label: 'Data Table', icon: Table2 },
  { id: 'mapping', label: 'Field Mapping', icon: GitBranch },
];

export function AppSidebar({
  datasets,
  activeDatasetId,
  activeView,
  qualityIssuesCount,
  collapsed,
  mobileOpen,
  theme,
  onSelectView,
  onSelectDataset,
  onDeleteDataset,
  onOpenImport,
  onRestoreSamples,
  onToggleTheme,
  onCloseMobile,
}: AppSidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand */}
      <div
        className={cn(
          'flex h-14 items-center border-b border-sidebar-border px-4',
          collapsed ? 'justify-center px-2' : 'justify-between'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight leading-none">
                PulseCSV
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground truncate">
                AI Data Workbench
              </div>
            </div>
          )}
        </div>
        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary Import CTA */}
      <div className={cn('p-3', collapsed && 'px-2')}>
        <Button
          onClick={() => {
            onOpenImport();
            onCloseMobile();
          }}
          className={cn('w-full justify-center gap-2', collapsed && 'px-0')}
          size={collapsed ? 'icon' : 'default'}
          title="Import CSV"
        >
          <Plus className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Import CSV</span>}
        </Button>
      </div>

      {/* Workspace Navigation */}
      <div className="px-3 py-1 space-y-1">
        {!collapsed && (
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </div>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              title={collapsed ? item.label : undefined}
              className={cn(
                'flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer',
                collapsed && 'justify-center px-0',
                active
                  ? 'bg-accent text-accent-foreground font-semibold'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              )}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </span>
              {!collapsed && item.id === 'quality' && qualityIssuesCount > 0 && (
                <Badge variant="amber" className="px-1.5 py-0 text-[10px] tabular-nums">
                  {qualityIssuesCount}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Datasets List */}
      <div className="mt-4 flex-1 overflow-y-auto px-3 py-1">
        {!collapsed && (
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Datasets ({datasets.length})
            </span>
            <button
              type="button"
              onClick={onRestoreSamples}
              title="Restore sample datasets"
              className="text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Samples
            </button>
          </div>
        )}

        <div className="space-y-1">
          {datasets.map((ds) => {
            const isSelected = ds.id === activeDatasetId;
            return (
              <div
                key={ds.id}
                className={cn(
                  'group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors',
                  collapsed && 'justify-center px-0',
                  isSelected
                    ? 'bg-primary/10 text-foreground font-medium'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectDataset(ds.id);
                    onCloseMobile();
                  }}
                  title={`${ds.name} (${ds.rowCount.toLocaleString()} rows)`}
                  className={cn(
                    'flex flex-1 items-center gap-2 min-w-0 text-left cursor-pointer',
                    collapsed && 'justify-center'
                  )}
                >
                  <Database className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  {!collapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{ds.name}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
                        <span>{ds.rowCount.toLocaleString()} rows</span>
                        {ds.isSample && (
                          <Badge variant="outline" className="px-1 py-0 text-[9px]">
                            Sample
                          </Badge>
                        )}
                      </div>
                    </div>
                  )}
                </button>
                {!collapsed && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDataset(ds.id);
                    }}
                    title="Delete dataset"
                    className="opacity-0 group-hover:opacity-100 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-opacity cursor-pointer"
                    aria-label={`Delete ${ds.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-sidebar-border p-3 space-y-2">
        <button
          type="button"
          onClick={onToggleTheme}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer',
            collapsed && 'justify-center px-0'
          )}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 shrink-0" />
          ) : (
            <Moon className="h-4 w-4 shrink-0" />
          )}
          {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
        </button>

        {!collapsed && (
          <div className="rounded-lg bg-muted/50 px-2.5 py-2 text-[10px] text-muted-foreground leading-relaxed">
            Local-first IndexedDB · Tauri desktop-ready
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-r border-sidebar-border transition-all duration-200',
          collapsed ? 'w-[68px]' : 'w-[264px]'
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarBody}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 w-[272px] border-r border-sidebar-border shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
