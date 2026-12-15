import type { ColumnMapping, DatasetRecord, DatasetSummary } from '@/types/dataset';

/**
 * Persistence boundary designed so the web IndexedDB implementation can be
 * swapped for a Tauri/Electron SQLite or filesystem adapter without touching UI/engine code.
 */
export interface StorageAdapter {
  listDatasetSummaries(): Promise<DatasetSummary[]>;
  listDatasets(): Promise<DatasetRecord[]>;
  getDataset(id: string): Promise<DatasetRecord | null>;
  saveDataset(dataset: DatasetRecord): Promise<void>;
  updateMappings(datasetId: string, mappings: ColumnMapping[]): Promise<void>;
  deleteDataset(id: string): Promise<void>;
  getActiveDatasetId(): Promise<string | null>;
  setActiveDatasetId(id: string | null): Promise<void>;
}

/**
 * File I/O boundary designed so browser FileReader / Blob downloads can be
 * swapped for native macOS open/save dialogs in Tauri or Electron.
 */
export interface FileIOAdapter {
  saveCsvFile(defaultFileName: string, csvContent: string): Promise<void>;
}
