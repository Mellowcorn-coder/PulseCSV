import { useState } from 'react';
import {
  FileSpreadsheet,
  GitBranch,
  Loader2,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { AiAssistantDrawer } from '@/components/ai/AiAssistantDrawer';
import { ChartsGrid } from '@/components/dashboard/ChartsGrid';
import { DashboardBlueprintDialog } from '@/components/dashboard/DashboardBlueprintDialog';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { InsightsStrip } from '@/components/dashboard/InsightsStrip';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { PinnedChartsSection } from '@/components/dashboard/PinnedChartsSection';
import { ColumnMapper } from '@/components/import/ColumnMapper';
import { ImportWizardDialog } from '@/components/import/ImportWizardDialog';
import { AppSidebar, type ActiveView } from '@/components/layout/AppSidebar';
import { TopHeader } from '@/components/layout/TopHeader';
import { DataQualityView } from '@/components/quality/DataQualityView';
import { DataTableCard } from '@/components/table/DataTableCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TooltipProvider } from '@/components/ui/tooltip';
import { inferColumnMappings } from '@/engine/csvInference';
import { useDashboardStore } from '@/hooks/useDashboardStore';
import { useTheme } from '@/hooks/useTheme';
import { formatBytes } from '@/lib/utils';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const store = useDashboardStore();

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [queuedQuestion, setQueuedQuestion] = useState<string | null>(null);
  const [blueprintOpen, setBlueprintOpen] = useState(false);

  const activeDataset = store.activeDataset;
  const qualityIssuesCount = store.qualityReport?.totalIssues ?? 0;

  return (
    <TooltipProvider>
      <div className="flex min-h-screen bg-background text-foreground">
        <AppSidebar
          datasets={store.datasets}
          activeDatasetId={activeDataset?.id ?? null}
          activeView={activeView}
          qualityIssuesCount={qualityIssuesCount}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          theme={theme}
          onSelectView={setActiveView}
          onSelectDataset={(id) => void store.selectDataset(id)}
          onDeleteDataset={(id) => void store.deleteDataset(id)}
          onOpenImport={() => setImportOpen(true)}
          onRestoreSamples={() => void store.restoreSampleDatasets()}
          onToggleTheme={toggleTheme}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <div className="flex flex-1 flex-col min-w-0">
          <TopHeader
            datasets={store.datasets}
            activeDataset={activeDataset}
            activeView={activeView}
            filteredCount={store.filteredRows.length}
            filtersActive={store.filtersActive}
            sidebarCollapsed={sidebarCollapsed}
            aiOpen={aiOpen}
            theme={theme}
            onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onSelectDataset={(id) => void store.selectDataset(id)}
            onSelectView={setActiveView}
            onToggleAi={() => setAiOpen((o) => !o)}
            onOpenImport={() => setImportOpen(true)}
            onExportCsv={() => void store.exportFilteredCsv()}
            onToggleTheme={toggleTheme}
          />

          <div className="flex flex-1 min-w-0">
            <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 max-w-[1600px] w-full mx-auto space-y-5">
              {store.isLoading ? (
                <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  Loading local datasets…
                </div>
              ) : !activeDataset ? (
                <Card className="mx-auto mt-10 max-w-lg text-center">
                  <CardContent className="p-8 space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <FileSpreadsheet className="h-6 w-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-lg font-semibold">No CSV Datasets Loaded</h2>
                      <p className="text-sm text-muted-foreground">
                        Upload any CSV file to inspect rows, check data quality, map columns, and ask AI questions.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                      <Button onClick={() => setImportOpen(true)}>
                        <UploadCloud className="h-4 w-4" />
                        Upload CSV File
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => void store.restoreSampleDatasets()}
                      >
                        <RotateCcw className="h-4 w-4" />
                        Load Sample Datasets
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {/* Dataset Summary Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-xl font-semibold tracking-tight truncate">
                          {activeDataset.name}
                        </h1>
                        {activeDataset.isSample && <Badge variant="secondary">Sample</Badge>}
                        <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                          {activeDataset.rowCount.toLocaleString()} rows × {activeDataset.headers.length} cols
                        </Badge>
                        {(activeDataset.cleaningHistory?.length ?? 0) > 0 && (
                          <Badge variant="emerald" className="text-[11px]">
                            Cleaned ({activeDataset.cleaningHistory?.length})
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground hidden sm:inline">
                          {activeDataset.fileName} ({formatBytes(activeDataset.fileSize)})
                        </span>
                      </div>
                      {activeDataset.description && (
                        <p className="text-xs text-muted-foreground">
                          {activeDataset.description}
                        </p>
                      )}
                    </div>

                    {/* View Switcher Pills */}
                    <div className="inline-flex flex-wrap rounded-lg border bg-card p-1 shadow-xs">
                      {(
                        [
                          ['overview', 'Overview'],
                          ['quality', qualityIssuesCount > 0 ? `Quality (${qualityIssuesCount})` : 'Quality'],
                          ['table', 'Table'],
                          ['mapping', 'Field Mapping'],
                        ] as const
                      ).map(([viewKey, label]) => (
                        <button
                          key={viewKey}
                          type="button"
                          onClick={() => setActiveView(viewKey)}
                          className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                            activeView === viewKey
                              ? 'bg-primary text-primary-foreground shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {activeView === 'mapping' ? (
                    <Card>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <CardTitle className="flex items-center gap-2 text-base">
                              <GitBranch className="h-4 w-4 text-blue-500" />
                              Column Field Mapping
                            </CardTitle>
                            <CardDescription className="mt-1">
                              Changes apply immediately to KPI cards, charts, quality checks, filters, and CSV exports.
                            </CardDescription>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setActiveView('overview')}
                          >
                            Back to Dashboard
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <ColumnMapper
                          mappings={activeDataset.mappings}
                          onChange={(next) => void store.updateActiveMappings(next)}
                          onResetAuto={() =>
                            void store.updateActiveMappings(
                              inferColumnMappings(activeDataset.headers, activeDataset.rows)
                            )
                          }
                        />
                      </CardContent>
                    </Card>
                  ) : activeView === 'quality' && store.qualityReport ? (
                    <DataQualityView
                      dataset={activeDataset}
                      report={store.qualityReport}
                      onApplyCleaning={store.applyCleaning}
                      onUndoCleaning={store.undoCleaning}
                      onRevertOriginal={store.revertCleaning}
                    />
                  ) : (
                    <>
                      <FilterBar
                        rows={activeDataset.rows}
                        mappings={activeDataset.mappings}
                        filters={store.filters}
                        filtersActive={store.filtersActive}
                        onSearchChange={store.setSearch}
                        onToggleCategoryValue={store.toggleCategoryFilterValue}
                        onClearCategory={store.clearCategoryFilter}
                        onDateRangeChange={store.setDateRangeFilter}
                        onMetricRangeChange={store.setMetricRangeFilter}
                        onClearCrossFilter={store.clearCrossFilter}
                        onResetAll={store.resetAllFilters}
                      />

                      {activeView === 'overview' && (
                        <>
                          <KpiCards kpis={store.kpis} />

                          <InsightsStrip
                            insights={store.insights}
                            suggestedQuestions={store.suggestedQuestions}
                            onFilterByHint={(col, val) => {
                              store.applySingleCategoryFilter(col, val);
                            }}
                            onAskQuestion={(q) => {
                              setQueuedQuestion(q);
                              setAiOpen(true);
                            }}
                            onOpenBlueprint={() => setBlueprintOpen(true)}
                          />

                          <ChartsGrid
                            rows={store.filteredRows}
                            mappings={activeDataset.mappings}
                            configs={store.chartConfigs}
                            crossFilter={store.filters.crossFilter}
                            onConfigsChange={store.setChartConfigs}
                            onToggleCrossFilter={store.toggleCrossFilter}
                          />

                          <PinnedChartsSection
                            widgets={activeDataset.pinnedCharts ?? []}
                            rows={store.filteredRows}
                            mappings={activeDataset.mappings}
                            onRemoveWidget={(id) => void store.unpinChart(id)}
                          />
                        </>
                      )}

                      <DataTableCard
                        rows={store.sortedRows}
                        totalUnfilteredCount={activeDataset.rowCount}
                        mappings={activeDataset.mappings}
                        sortConfig={store.sortConfig}
                        page={store.page}
                        pageSize={store.pageSize}
                        filtersActive={store.filtersActive}
                        onToggleSort={store.toggleSort}
                        onPageChange={store.setPage}
                        onPageSizeChange={store.setPageSize}
                        onUpdateMappings={(next) => void store.updateActiveMappings(next)}
                        onExportCsv={() => void store.exportFilteredCsv()}
                      />
                    </>
                  )}
                </>
              )}
            </main>

            {activeDataset && (
              <AiAssistantDrawer
                open={aiOpen}
                datasetId={activeDataset.id}
                datasetName={activeDataset.name}
                allRows={activeDataset.rows}
                filteredRows={store.filteredRows}
                filtersActive={store.filtersActive}
                mappings={activeDataset.mappings}
                suggestedQuestions={store.suggestedQuestions}
                queuedQuestion={queuedQuestion}
                onConsumeQueuedQuestion={() => setQueuedQuestion(null)}
                onClose={() => setAiOpen(false)}
                onPinChart={(widget) => void store.pinChart(widget)}
              />
            )}
          </div>
        </div>

        <ImportWizardDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onComplete={async (dataset) => {
            await store.addDataset(dataset);
            setActiveView('overview');
          }}
        />

        {activeDataset && store.dashboardBlueprint && (
          <DashboardBlueprintDialog
            open={blueprintOpen}
            onOpenChange={setBlueprintOpen}
            blueprint={store.dashboardBlueprint}
            mappings={activeDataset.mappings}
            currentConfigs={store.chartConfigs}
            onApply={(params) => void store.applyDashboardBlueprint(params)}
          />
        )}
      </div>
    </TooltipProvider>
  );
}

export default App;
