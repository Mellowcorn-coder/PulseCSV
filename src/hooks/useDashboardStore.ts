import { useCallback, useEffect, useMemo, useState } from 'react';
import { fileIOAdapter, storageAdapter } from '@/adapters';
import { getBuiltInSampleDatasets } from '@/data/sampleDatasets';
import {
  generateAutomatedInsights,
  generateDashboardBlueprint,
  generateSuggestedQuestions,
} from '@/engine/analyticsInsights';
import { buildDefaultChartConfigs } from '@/engine/csvInference';
import {
  applyCleaningOperation,
  revertToOriginalDataset,
  undoLastCleaning,
  type CleaningOperation,
} from '@/engine/dataCleaner';
import { analyzeDataQuality } from '@/engine/dataQuality';
import {
  computeKpis,
  filterRows,
  hasActiveFilters,
  serializeFilteredCsv,
  sortRows,
} from '@/engine/queryEngine';
import type {
  ColumnMapping,
  CrossFilter,
  DashboardViewConfigs,
  DatasetRecord,
  DatasetSummary,
  FilterState,
  PinnedChartWidget,
  SortConfig,
} from '@/types/dataset';

const EMPTY_FILTERS: FilterState = {
  search: '',
  categories: {},
  dateRange: {},
  metricRanges: {},
  crossFilter: null,
};

function toSummary(ds: DatasetRecord): DatasetSummary {
  return {
    id: ds.id,
    name: ds.name,
    fileName: ds.fileName,
    fileSize: ds.fileSize,
    rowCount: ds.rowCount,
    columnCount: ds.headers.length,
    createdAt: ds.createdAt,
    updatedAt: ds.updatedAt,
    isSample: ds.isSample,
    description: ds.description,
    cleaningCount: ds.cleaningHistory?.length ?? 0,
  };
}

export function useDashboardStore() {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [activeDataset, setActiveDataset] = useState<DatasetRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [chartConfigs, setChartConfigs] = useState<DashboardViewConfigs>({
    bar: { categoryKey: '', metricKey: '__count__', aggregation: 'count', limit: 8 },
    line: { dateKey: '', metricKey: '__count__', aggregation: 'count', granularity: 'month' },
    donut: { categoryKey: '', metricKey: '__count__', aggregation: 'count', maxSlices: 6 },
  });

  // Load lightweight dataset summaries + only the active dataset payload into memory
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        let summaries = await storageAdapter.listDatasetSummaries();
        if (summaries.length === 0) {
          const samples = getBuiltInSampleDatasets();
          for (const sample of samples) {
            await storageAdapter.saveDataset(sample);
          }
          summaries = samples.map(toSummary);
        }

        const savedActiveId = await storageAdapter.getActiveDatasetId();
        const chosenSummary =
          summaries.find((d) => d.id === savedActiveId) ?? summaries[0] ?? null;
        const chosenFull = chosenSummary
          ? await storageAdapter.getDataset(chosenSummary.id)
          : null;

        if (!cancelled) {
          setDatasets(summaries);
          if (chosenFull) {
            setActiveDataset(chosenFull);
            setChartConfigs(buildDefaultChartConfigs(chosenFull.mappings));
          }
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const syncSavedDataset = useCallback((updated: DatasetRecord) => {
    setActiveDataset(updated);
    const summary = toSummary(updated);
    setDatasets((prev) => [summary, ...prev.filter((d) => d.id !== updated.id)]);
  }, []);

  const selectDataset = useCallback(async (id: string) => {
    const target = await storageAdapter.getDataset(id);
    if (!target) return;
    setActiveDataset(target);
    setFilters(EMPTY_FILTERS);
    setSortConfig(null);
    setPage(1);
    setChartConfigs(buildDefaultChartConfigs(target.mappings));
    await storageAdapter.setActiveDatasetId(id);
  }, []);

  const addDataset = useCallback(
    async (dataset: DatasetRecord) => {
      await storageAdapter.saveDataset(dataset);
      await storageAdapter.setActiveDatasetId(dataset.id);
      syncSavedDataset(dataset);
      setFilters(EMPTY_FILTERS);
      setSortConfig(null);
      setPage(1);
      setChartConfigs(buildDefaultChartConfigs(dataset.mappings));
    },
    [syncSavedDataset]
  );

  const deleteDataset = useCallback(
    async (id: string) => {
      await storageAdapter.deleteDataset(id);
      const remaining = datasets.filter((d) => d.id !== id);
      setDatasets(remaining);

      if (activeDataset?.id === id) {
        const nextSummary = remaining[0] ?? null;
        const nextFull = nextSummary ? await storageAdapter.getDataset(nextSummary.id) : null;
        setActiveDataset(nextFull);
        setFilters(EMPTY_FILTERS);
        setSortConfig(null);
        setPage(1);
        if (nextFull) {
          setChartConfigs(buildDefaultChartConfigs(nextFull.mappings));
          await storageAdapter.setActiveDatasetId(nextFull.id);
        } else {
          await storageAdapter.setActiveDatasetId(null);
        }
      }
    },
    [activeDataset?.id, datasets]
  );

  const updateActiveMappings = useCallback(
    async (nextMappings: ColumnMapping[]) => {
      if (!activeDataset) return;
      await storageAdapter.updateMappings(activeDataset.id, nextMappings);
      const updated: DatasetRecord = {
        ...activeDataset,
        mappings: nextMappings,
        updatedAt: Date.now(),
      };
      syncSavedDataset(updated);

      const activeKeys = new Set(
        nextMappings.filter((m) => m.role !== 'ignore').map((m) => m.sourceKey)
      );
      const defaults = buildDefaultChartConfigs(nextMappings);
      setChartConfigs((prev) => ({
        bar: {
          ...prev.bar,
          categoryKey: activeKeys.has(prev.bar.categoryKey)
            ? prev.bar.categoryKey
            : defaults.bar.categoryKey,
          metricKey:
            prev.bar.metricKey === '__count__' || activeKeys.has(prev.bar.metricKey)
              ? prev.bar.metricKey
              : defaults.bar.metricKey,
        },
        line: {
          ...prev.line,
          dateKey: activeKeys.has(prev.line.dateKey)
            ? prev.line.dateKey
            : defaults.line.dateKey,
          metricKey:
            prev.line.metricKey === '__count__' || activeKeys.has(prev.line.metricKey)
              ? prev.line.metricKey
              : defaults.line.metricKey,
        },
        donut: {
          ...prev.donut,
          categoryKey: activeKeys.has(prev.donut.categoryKey)
            ? prev.donut.categoryKey
            : defaults.donut.categoryKey,
          metricKey:
            prev.donut.metricKey === '__count__' || activeKeys.has(prev.donut.metricKey)
              ? prev.donut.metricKey
              : defaults.donut.metricKey,
        },
      }));
    },
    [activeDataset, syncSavedDataset]
  );

  const applyCleaning = useCallback(
    async (op: CleaningOperation) => {
      if (!activeDataset) return;
      const cleaned = applyCleaningOperation(activeDataset, op);
      await storageAdapter.saveDataset(cleaned);
      syncSavedDataset(cleaned);
      setFilters(EMPTY_FILTERS);
      setPage(1);
    },
    [activeDataset, syncSavedDataset]
  );

  const undoCleaning = useCallback(async () => {
    if (!activeDataset) return;
    const restored = undoLastCleaning(activeDataset);
    await storageAdapter.saveDataset(restored);
    syncSavedDataset(restored);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  }, [activeDataset, syncSavedDataset]);

  const revertCleaning = useCallback(async () => {
    if (!activeDataset) return;
    const original = revertToOriginalDataset(activeDataset);
    await storageAdapter.saveDataset(original);
    syncSavedDataset(original);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  }, [activeDataset, syncSavedDataset]);

  const applyDashboardBlueprint = useCallback(
    async (params: { kpiKeys: string[]; chartConfigs: DashboardViewConfigs }) => {
      if (!activeDataset) return;
      setChartConfigs(params.chartConfigs);
      const updated: DatasetRecord = {
        ...activeDataset,
        preferredKpiKeys: params.kpiKeys,
        updatedAt: Date.now(),
      };
      await storageAdapter.saveDataset(updated);
      syncSavedDataset(updated);
    },
    [activeDataset, syncSavedDataset]
  );

  const pinChart = useCallback(
    async (widget: PinnedChartWidget) => {
      if (!activeDataset) return;
      const updated: DatasetRecord = {
        ...activeDataset,
        pinnedCharts: [...(activeDataset.pinnedCharts ?? []), widget],
        updatedAt: Date.now(),
      };
      await storageAdapter.saveDataset(updated);
      syncSavedDataset(updated);
    },
    [activeDataset, syncSavedDataset]
  );

  const unpinChart = useCallback(
    async (widgetId: string) => {
      if (!activeDataset) return;
      const updated: DatasetRecord = {
        ...activeDataset,
        pinnedCharts: (activeDataset.pinnedCharts ?? []).filter((w) => w.id !== widgetId),
        updatedAt: Date.now(),
      };
      await storageAdapter.saveDataset(updated);
      syncSavedDataset(updated);
    },
    [activeDataset, syncSavedDataset]
  );

  const restoreSampleDatasets = useCallback(async () => {
    const samples = getBuiltInSampleDatasets();
    for (const sample of samples) {
      await storageAdapter.saveDataset(sample);
    }
    const summaries = await storageAdapter.listDatasetSummaries();
    setDatasets(summaries);
    if (!activeDataset && summaries[0]) {
      const first = await storageAdapter.getDataset(summaries[0].id);
      if (first) {
        setActiveDataset(first);
        setChartConfigs(buildDefaultChartConfigs(first.mappings));
        await storageAdapter.setActiveDatasetId(first.id);
      }
    }
  }, [activeDataset]);

  // Filter helpers
  const setSearch = useCallback((search: string) => {
    setFilters((prev) => ({ ...prev, search }));
    setPage(1);
  }, []);

  const toggleCategoryFilterValue = useCallback((columnKey: string, value: string) => {
    setFilters((prev) => {
      const current = prev.categories[columnKey] ?? [];
      const exists = current.includes(value);
      const nextValues = exists ? current.filter((v) => v !== value) : [...current, value];
      const nextCategories = { ...prev.categories };
      if (nextValues.length === 0) {
        delete nextCategories[columnKey];
      } else {
        nextCategories[columnKey] = nextValues;
      }
      return { ...prev, categories: nextCategories };
    });
    setPage(1);
  }, []);

  const applySingleCategoryFilter = useCallback((columnKey: string, value: string) => {
    setFilters((prev) => ({
      ...prev,
      categories: { ...prev.categories, [columnKey]: [value] },
    }));
    setPage(1);
  }, []);

  const clearCategoryFilter = useCallback((columnKey: string) => {
    setFilters((prev) => {
      const nextCategories = { ...prev.categories };
      delete nextCategories[columnKey];
      return { ...prev, categories: nextCategories };
    });
    setPage(1);
  }, []);

  const setDateRangeFilter = useCallback((start?: string, end?: string, dateColumnKey?: string) => {
    setFilters((prev) => ({
      ...prev,
      dateColumnKey: dateColumnKey ?? prev.dateColumnKey,
      dateRange: { start: start || undefined, end: end || undefined },
    }));
    setPage(1);
  }, []);

  const setMetricRangeFilter = useCallback((columnKey: string, min?: number, max?: number) => {
    setFilters((prev) => {
      const nextRanges = { ...prev.metricRanges };
      if (min === undefined && max === undefined) {
        delete nextRanges[columnKey];
      } else {
        nextRanges[columnKey] = { min, max };
      }
      return { ...prev, metricRanges: nextRanges };
    });
    setPage(1);
  }, []);

  const toggleCrossFilter = useCallback((next: CrossFilter) => {
    setFilters((prev) => {
      const isSame =
        prev.crossFilter &&
        prev.crossFilter.columnKey === next.columnKey &&
        prev.crossFilter.value === next.value;
      return {
        ...prev,
        crossFilter: isSame ? null : next,
      };
    });
    setPage(1);
  }, []);

  const clearCrossFilter = useCallback(() => {
    setFilters((prev) => ({ ...prev, crossFilter: null }));
    setPage(1);
  }, []);

  const resetAllFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  }, []);

  const toggleSort = useCallback((columnKey: string) => {
    setSortConfig((prev) => {
      if (!prev || prev.columnKey !== columnKey) {
        return { columnKey, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { columnKey, direction: 'desc' };
      }
      return null;
    });
    setPage(1);
  }, []);

  // Derived data computations
  const filteredRows = useMemo(() => {
    if (!activeDataset) return [];
    return filterRows(activeDataset.rows, activeDataset.mappings, filters);
  }, [activeDataset, filters]);

  const sortedRows = useMemo(() => {
    if (!activeDataset) return [];
    return sortRows(filteredRows, sortConfig, activeDataset.mappings);
  }, [activeDataset, filteredRows, sortConfig]);

  const kpis = useMemo(() => {
    if (!activeDataset) return [];
    return computeKpis(
      activeDataset.rows,
      filteredRows,
      activeDataset.mappings,
      activeDataset.preferredKpiKeys
    );
  }, [activeDataset, filteredRows]);

  const qualityReport = useMemo(() => {
    if (!activeDataset) return null;
    return analyzeDataQuality(
      activeDataset.headers,
      activeDataset.rows,
      activeDataset.mappings
    );
  }, [activeDataset]);

  const insights = useMemo(() => {
    if (!activeDataset) return [];
    return generateAutomatedInsights(filteredRows, activeDataset.mappings);
  }, [activeDataset, filteredRows]);

  const suggestedQuestions = useMemo(() => {
    if (!activeDataset) return [];
    return generateSuggestedQuestions(activeDataset.mappings, activeDataset.rows);
  }, [activeDataset]);

  const dashboardBlueprint = useMemo(() => {
    if (!activeDataset) return null;
    return generateDashboardBlueprint(activeDataset.rows, activeDataset.mappings);
  }, [activeDataset]);

  const exportFilteredCsv = useCallback(async () => {
    if (!activeDataset) return;
    const csvContent = serializeFilteredCsv(sortedRows, activeDataset.mappings);
    const baseName = activeDataset.fileName.replace(/\.[^.]+$/, '');
    const suffix = hasActiveFilters(filters) ? '-filtered' : '-export';
    await fileIOAdapter.saveCsvFile(`${baseName}${suffix}.csv`, csvContent);
  }, [activeDataset, sortedRows, filters]);

  return {
    datasets,
    activeDataset,
    isLoading,
    filters,
    filtersActive: hasActiveFilters(filters),
    sortConfig,
    page,
    pageSize,
    chartConfigs,
    filteredRows,
    sortedRows,
    kpis,
    qualityReport,
    insights,
    suggestedQuestions,
    dashboardBlueprint,
    setPage,
    setPageSize,
    setChartConfigs,
    selectDataset,
    addDataset,
    deleteDataset,
    updateActiveMappings,
    applyCleaning,
    undoCleaning,
    revertCleaning,
    applyDashboardBlueprint,
    pinChart,
    unpinChart,
    restoreSampleDatasets,
    setSearch,
    toggleCategoryFilterValue,
    applySingleCategoryFilter,
    clearCategoryFilter,
    setDateRangeFilter,
    setMetricRangeFilter,
    toggleCrossFilter,
    clearCrossFilter,
    resetAllFilters,
    toggleSort,
    exportFilteredCsv,
  };
}
