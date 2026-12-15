import type { ColumnMapping, CsvRow, DatasetRecord } from '@/types/dataset';
import type {
  WorkerParseFailure,
  WorkerParseRequest,
  WorkerParseSuccess,
} from '@/workers/csvParser.worker';
import { parseCsvInput } from '@/workers/csvParseCore';
import CsvParserWorker from '@/workers/csvParser.worker?worker&inline';
import { inferColumnMappings } from '@/engine/csvInference';

export interface ParsedCsvResult {
  headers: string[];
  rows: CsvRow[];
  delimiter: string;
  errorsCount: number;
  inferredMappings: ColumnMapping[];
}

function formatWorkerErrorEvent(err: ErrorEvent): string {
  const details = [err.message, err.filename, err.lineno ? `line ${err.lineno}` : '']
    .filter(Boolean)
    .join(' ');
  return details || 'Web Worker failed to load or execute';
}

function runWorkerParse(params: {
  file?: File;
  text?: string;
  delimiter?: string;
  hasHeader: boolean;
}): Promise<{
  headers: string[];
  rows: CsvRow[];
  delimiter: string;
  errorsCount: number;
}> {
  const requestId = crypto.randomUUID();
  const worker = new CsvParserWorker();

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<WorkerParseSuccess | WorkerParseFailure>) => {
      const payload = event.data;
      if (!payload || payload.requestId !== requestId) return;
      settled = true;
      cleanup();

      if (!payload.ok) {
        reject(new Error(payload.error));
        return;
      }

      resolve({
        headers: payload.headers,
        rows: payload.rows,
        delimiter: payload.delimiter,
        errorsCount: payload.errorsCount,
      });
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WorkerTransportError(formatWorkerErrorEvent(err)));
    };

    worker.onmessageerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WorkerTransportError('Failed to deserialize worker message'));
    };

    const message: WorkerParseRequest = {
      requestId,
      file: params.file,
      text: params.text,
      delimiter: params.delimiter,
      hasHeader: params.hasHeader,
    };

    try {
      worker.postMessage(message);
    } catch (err) {
      settled = true;
      cleanup();
      reject(
        new WorkerTransportError(
          err instanceof Error ? err.message : 'Unable to send file to CSV worker'
        )
      );
    }
  });
}

class WorkerTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkerTransportError';
  }
}

export async function parseCsvInWorker(params: {
  file?: File;
  text?: string;
  delimiter?: string;
  hasHeader: boolean;
}): Promise<ParsedCsvResult> {
  let rawResult: {
    headers: string[];
    rows: CsvRow[];
    delimiter: string;
    errorsCount: number;
  };

  try {
    rawResult = await runWorkerParse(params);
  } catch (err) {
    // Only fall back to main-thread parsing if the Web Worker itself could not load/transport,
    // never swallow genuine CSV content/parse errors returned by the worker.
    if (err instanceof WorkerTransportError || !(err instanceof Error)) {
      console.warn('CSV Web Worker unavailable, falling back to main-thread parser:', err);
      rawResult = await parseCsvInput(params);
    } else {
      throw err;
    }
  }

  const inferredMappings = inferColumnMappings(rawResult.headers, rawResult.rows);
  return {
    headers: rawResult.headers,
    rows: rawResult.rows,
    delimiter: rawResult.delimiter,
    errorsCount: rawResult.errorsCount,
    inferredMappings,
  };
}

export function buildDatasetRecord(params: {
  name: string;
  fileName: string;
  fileSize: number;
  delimiter: string;
  hasHeader: boolean;
  headers: string[];
  rows: CsvRow[];
  mappings: ColumnMapping[];
  isSample?: boolean;
  description?: string;
  id?: string;
}): DatasetRecord {
  const now = Date.now();
  return {
    id: params.id ?? crypto.randomUUID(),
    name: params.name.trim() || params.fileName.replace(/\.[^.]+$/, ''),
    fileName: params.fileName,
    fileSize: params.fileSize,
    delimiter: params.delimiter,
    hasHeader: params.hasHeader,
    createdAt: now,
    updatedAt: now,
    isSample: params.isSample,
    description: params.description,
    rowCount: params.rows.length,
    headers: params.headers,
    mappings: params.mappings,
    rows: params.rows,
  };
}
