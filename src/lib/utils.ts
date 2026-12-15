import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ColumnFormat } from '@/types/dataset';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMetricValue(
  value: number,
  format: ColumnFormat = 'number',
  compact = false
): string {
  if (!Number.isFinite(value)) return '—';

  const notation = compact && Math.abs(value) >= 10_000 ? 'compact' : 'standard';

  if (format === 'currency') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation,
      maximumFractionDigits: compact ? 1 : Math.abs(value) >= 100 ? 0 : 2,
    }).format(value);
  }

  if (format === 'percent') {
    const ratio = Math.abs(value) > 0 && Math.abs(value) < 1 ? value : value / 100;
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(ratio);
  }

  return new Intl.NumberFormat('en-US', {
    notation,
    maximumFractionDigits: compact ? 1 : Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

export function formatShortDate(isoOrTimestamp: number | string): string {
  const date = typeof isoOrTimestamp === 'number' ? new Date(isoOrTimestamp) : new Date(isoOrTimestamp);
  if (Number.isNaN(date.getTime())) return String(isoOrTimestamp);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
