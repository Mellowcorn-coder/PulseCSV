import type { CsvRow } from '@/types/dataset';
import { parseCsvInput } from './csvParseCore';

export interface WorkerParseRequest {
  requestId: string;
  file?: File;
  text?: string;
  delimiter?: string; // '' for auto-detect
  hasHeader: boolean;
}

export interface WorkerParseSuccess {
  requestId: string;
  ok: true;
  headers: string[];
  rows: CsvRow[];
  delimiter: string;
  errorsCount: number;
}

export interface WorkerParseFailure {
  requestId: string;
  ok: false;
  error: string;
}

self.onmessage = async (event: MessageEvent<WorkerParseRequest>) => {
  const { requestId, file, text, delimiter, hasHeader } = event.data;

  try {
    const result = await parseCsvInput({ file, text, delimiter, hasHeader });
    const success: WorkerParseSuccess = {
      requestId,
      ok: true,
      headers: result.headers,
      rows: result.rows,
      delimiter: result.delimiter,
      errorsCount: result.errorsCount,
    };
    self.postMessage(success);
  } catch (err) {
    const fail: WorkerParseFailure = {
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse CSV file.',
    };
    self.postMessage(fail);
  }
};
