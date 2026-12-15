import Papa from 'papaparse';
import type { CsvRow } from '@/types/dataset';

export interface CsvParseOptions {
  file?: File;
  text?: string;
  delimiter?: string; // '' for auto-detect
  hasHeader: boolean;
}

export interface CsvParseCoreResult {
  headers: string[];
  rows: CsvRow[];
  delimiter: string;
  errorsCount: number;
}

/**
 * Decodes a File/Blob safely, handling UTF-8, UTF-8 BOM, UTF-16 LE/BE BOMs,
 * and falling back to Windows-1252 for legacy spreadsheet exports.
 */
export async function decodeCsvBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2) {
    // UTF-16 LE BOM
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    // UTF-16 BE BOM
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
  }

  // Strip UTF-8 BOM if present
  const utf8Bytes =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
      ? bytes.subarray(3)
      : bytes;

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(utf8Bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(utf8Bytes);
  }
}

export function normalizeParsedData(
  rawRows: unknown[],
  hasHeader: boolean,
  metaFields?: string[]
): { headers: string[]; rows: CsvRow[] } {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  if (hasHeader) {
    const rawHeaders =
      metaFields && metaFields.length > 0
        ? metaFields
        : typeof rawRows[0] === 'object' && rawRows[0] !== null
          ? Object.keys(rawRows[0] as Record<string, unknown>)
          : [];

    const seen = new Map<string, number>();
    const headerMap: Array<{ original: string; clean: string }> = rawHeaders.map((h, idx) => {
      const base = (h ?? '').trim() || `Column_${idx + 1}`;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      const clean = count === 0 ? base : `${base}_${count + 1}`;
      return { original: h, clean };
    });

    const headers = headerMap.map((m) => m.clean);
    const rows: CsvRow[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const item = rawRows[i] as Record<string, unknown> | undefined;
      if (!item || typeof item !== 'object') continue;
      const normalized: CsvRow = {};
      let hasAnyValue = false;
      for (let j = 0; j < headerMap.length; j++) {
        const { original, clean } = headerMap[j];
        const rawVal = Object.prototype.hasOwnProperty.call(item, original)
          ? item[original]
          : undefined;
        const val = rawVal == null ? '' : String(rawVal);
        if (val.trim() !== '') hasAnyValue = true;
        normalized[clean] = val;
      }
      if (hasAnyValue) rows.push(normalized);
    }

    return { headers, rows };
  }

  // Headerless mode: rows are string[][]
  const matrix = rawRows as unknown[][];
  let maxCols = 0;
  for (let i = 0; i < Math.min(matrix.length, 100); i++) {
    if (Array.isArray(matrix[i]) && matrix[i].length > maxCols) {
      maxCols = matrix[i].length;
    }
  }
  const headers = Array.from({ length: maxCols }, (_, idx) => `Column_${idx + 1}`);
  const rows: CsvRow[] = [];

  for (let i = 0; i < matrix.length; i++) {
    const arr = matrix[i];
    if (!Array.isArray(arr)) continue;
    const normalized: CsvRow = {};
    let hasAnyValue = false;
    for (let j = 0; j < headers.length; j++) {
      const val = arr[j] == null ? '' : String(arr[j]);
      if (val.trim() !== '') hasAnyValue = true;
      normalized[headers[j]] = val;
    }
    if (hasAnyValue) rows.push(normalized);
  }

  return { headers, rows };
}

export async function parseCsvInput(options: CsvParseOptions): Promise<CsvParseCoreResult> {
  const { file, text, delimiter, hasHeader } = options;

  let csvText: string;
  if (file) {
    csvText = await decodeCsvBlob(file);
  } else if (typeof text === 'string') {
    csvText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } else {
    throw new Error('No CSV source provided.');
  }

  if (!csvText.trim()) {
    throw new Error('The CSV file is empty.');
  }

  const results = Papa.parse<Record<string, unknown> | unknown[]>(csvText, {
    header: hasHeader,
    delimiter: delimiter || '',
    skipEmptyLines: 'greedy',
    worker: false,
  });

  const { headers, rows } = normalizeParsedData(
    results.data as unknown[],
    hasHeader,
    results.meta?.fields
  );

  if (headers.length === 0 || rows.length === 0) {
    throw new Error('The CSV file appears to be empty or has no readable rows.');
  }

  return {
    headers,
    rows,
    delimiter: results.meta?.delimiter || delimiter || ',',
    errorsCount: results.errors?.length ?? 0,
  };
}
