import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ColumnMapping, DatasetRecord, DatasetSummary } from '@/types/dataset';
import type { StorageAdapter } from './types';

interface PulseCsvDb extends DBSchema {
  datasets: {
    key: string;
    value: DatasetRecord;
    indexes: { 'by-updated': number };
  };
  preferences: {
    key: string;
    value: { key: string; value: string | null };
  };
}

const DB_NAME = 'pulsecsv-dashboard-db';
const DB_VERSION = 1;
const ACTIVE_DATASET_PREF_KEY = 'activeDatasetId';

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

class WebStorageAdapter implements StorageAdapter {
  private dbPromise: Promise<IDBPDatabase<PulseCsvDb>> | null = null;

  private getDb(): Promise<IDBPDatabase<PulseCsvDb>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<PulseCsvDb>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('datasets')) {
            const store = db.createObjectStore('datasets', { keyPath: 'id' });
            store.createIndex('by-updated', 'updatedAt');
          }
          if (!db.objectStoreNames.contains('preferences')) {
            db.createObjectStore('preferences', { keyPath: 'key' });
          }
        },
      });
    }
    return this.dbPromise;
  }

  async listDatasetSummaries(): Promise<DatasetSummary[]> {
    const db = await this.getDb();
    const summaries: DatasetSummary[] = [];
    let cursor = await db.transaction('datasets', 'readonly').store.openCursor();
    while (cursor) {
      summaries.push(toSummary(cursor.value));
      cursor = await cursor.continue();
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async listDatasets(): Promise<DatasetRecord[]> {
    const db = await this.getDb();
    const all = await db.getAll('datasets');
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getDataset(id: string): Promise<DatasetRecord | null> {
    const db = await this.getDb();
    return (await db.get('datasets', id)) ?? null;
  }

  async saveDataset(dataset: DatasetRecord): Promise<void> {
    const db = await this.getDb();
    await db.put('datasets', dataset);
  }

  async updateMappings(datasetId: string, mappings: ColumnMapping[]): Promise<void> {
    const db = await this.getDb();
    const existing = await db.get('datasets', datasetId);
    if (!existing) return;
    await db.put('datasets', {
      ...existing,
      mappings,
      updatedAt: Date.now(),
    });
  }

  async deleteDataset(id: string): Promise<void> {
    const db = await this.getDb();
    await db.delete('datasets', id);
  }

  async getActiveDatasetId(): Promise<string | null> {
    const db = await this.getDb();
    const record = await db.get('preferences', ACTIVE_DATASET_PREF_KEY);
    return record?.value ?? null;
  }

  async setActiveDatasetId(id: string | null): Promise<void> {
    const db = await this.getDb();
    await db.put('preferences', { key: ACTIVE_DATASET_PREF_KEY, value: id });
  }
}

export const webStorageAdapter = new WebStorageAdapter();
