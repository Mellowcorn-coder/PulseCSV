import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Download,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { parseNumericValue } from '@/engine/csvInference';
import { cn, formatMetricValue } from '@/lib/utils';
import type { ColumnMapping, CsvRow, SortConfig } from '@/types/dataset';

interface DataTableCardProps {
  rows: CsvRow[];
  totalUnfilteredCount: number;
  mappings: ColumnMapping[];
  sortConfig: SortConfig | null;
  page: number;
  pageSize: number;
  filtersActive: boolean;
  onToggleSort: (columnKey: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onUpdateMappings: (next: ColumnMapping[]) => void;
  onExportCsv: () => void;
}

export function DataTableCard({
  rows,
  totalUnfilteredCount,
  mappings,
  sortConfig,
  page,
  pageSize,
  filtersActive,
  onToggleSort,
  onPageChange,
  onPageSizeChange,
  onUpdateMappings,
  onExportCsv,
}: DataTableCardProps) {
  const [compact, setCompact] = useState(false);
  const [inspectedRow, setInspectedRow] = useState<CsvRow | null>(null);

  const nonIgnoredCols = useMemo(
    () => mappings.filter((m) => m.role !== 'ignore'),
    [mappings]
  );
  const visibleCols = useMemo(() => {
    const vis = nonIgnoredCols.filter((m) => m.visibleInTable);
    return vis.length > 0 ? vis : nonIgnoredCols;
  }, [nonIgnoredCols]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = useMemo(
    () => rows.slice(startIdx, startIdx + pageSize),
    [rows, startIdx, pageSize]
  );

  const toggleColumnVisibility = (sourceKey: string) => {
    onUpdateMappings(
      mappings.map((m) =>
        m.sourceKey === sourceKey ? { ...m, visibleInTable: !m.visibleInTable } : m
      )
    );
  };

  const renderCellValue = (col: ColumnMapping, raw: string) => {
    const val = (raw ?? '').trim();
    if (!val) return <span className="text-muted-foreground/40">—</span>;

    if (col.role === 'metric') {
      const parsed = parseNumericValue(val);
      if (parsed !== null) {
        return formatMetricValue(parsed, col.format);
      }
    }

    if (col.role === 'category') {
      return (
        <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
          {val}
        </span>
      );
    }

    return val;
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>Records Explorer</CardTitle>
                <Badge variant={filtersActive ? 'blue' : 'secondary'} className="tabular-nums">
                  {rows.length.toLocaleString()}
                  {filtersActive ? ` of ${totalUnfilteredCount.toLocaleString()}` : ''} rows
                </Badge>
              </div>
              <CardDescription className="mt-1">
                Click column headers to sort · Click any row to inspect all fields
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCompact((c) => !c)}
                className="h-8 text-xs"
              >
                {compact ? 'Comfortable' : 'Compact'}
              </Button>

              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                    <Columns3 className="h-3.5 w-3.5" />
                    Columns ({visibleCols.length}/{nonIgnoredCols.length})
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-60 p-2.5">
                  <div className="mb-2 text-xs font-semibold">Visible Table Columns</div>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {nonIgnoredCols.map((col) => (
                      <label
                        key={col.sourceKey}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted cursor-pointer"
                      >
                        <Checkbox
                          checked={col.visibleInTable}
                          onCheckedChange={() => toggleColumnVisibility(col.sourceKey)}
                        />
                        <span className="truncate">{col.label}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Button
                variant="default"
                size="sm"
                onClick={onExportCsv}
                disabled={rows.length === 0}
                className="h-8 text-xs gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export {filtersActive ? 'Filtered ' : ''}CSV
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="rounded-xl border overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-muted/50 border-b">
                <tr>
                  {visibleCols.map((col) => {
                    const isSorted = sortConfig?.columnKey === col.sourceKey;
                    const isMetric = col.role === 'metric';

                    return (
                      <th key={col.sourceKey} className="whitespace-nowrap px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleSort(col.sourceKey)}
                          className={cn(
                            'inline-flex items-center gap-1.5 font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer',
                            isSorted && 'text-foreground',
                            isMetric && 'w-full justify-end'
                          )}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            sortConfig.direction === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-blue-500" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-blue-500" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-45" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(visibleCols.length, 1)}
                      className="py-12 text-center text-sm text-muted-foreground"
                    >
                      No records match the current search and filter criteria.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row, rowIdx) => (
                    <tr
                      key={startIdx + rowIdx}
                      onClick={() => setInspectedRow(row)}
                      className="hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      {visibleCols.map((col) => (
                        <td
                          key={col.sourceKey}
                          className={cn(
                            'px-3.5 whitespace-nowrap max-w-[240px] truncate',
                            compact ? 'py-1.5' : 'py-2.5',
                            col.role === 'metric' && 'text-right font-mono tabular-nums',
                            col.role === 'date' && 'font-mono tabular-nums text-muted-foreground'
                          )}
                          title={row[col.sourceKey]}
                        >
                          {renderCellValue(col, row[col.sourceKey] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>Rows per page</span>
              <Select
                value={String(pageSize)}
                onValueChange={(v) => {
                  onPageSizeChange(Number(v));
                  onPageChange(1);
                }}
              >
                <SelectTrigger className="w-[72px] h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
              <span className="tabular-nums hidden sm:inline">
                {rows.length === 0
                  ? '0 results'
                  : `${(startIdx + 1).toLocaleString()}–${Math.min(
                      startIdx + pageSize,
                      rows.length
                    ).toLocaleString()} of ${rows.length.toLocaleString()}`}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="mr-2 tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={safePage <= 1}
                onClick={() => onPageChange(1)}
                aria-label="First page"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={safePage <= 1}
                onClick={() => onPageChange(safePage - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={safePage >= totalPages}
                onClick={() => onPageChange(safePage + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={safePage >= totalPages}
                onClick={() => onPageChange(totalPages)}
                aria-label="Last page"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Row detail inspector modal */}
      <Dialog open={inspectedRow !== null} onOpenChange={(o) => !o && setInspectedRow(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Details</DialogTitle>
            <DialogDescription>
              Full field breakdown for the selected CSV record
            </DialogDescription>
          </DialogHeader>
          {inspectedRow && (
            <div className="divide-y rounded-lg border max-h-[60vh] overflow-y-auto">
              {mappings.map((col) => (
                <div
                  key={col.sourceKey}
                  className="grid grid-cols-[140px_1fr] gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-foreground">{col.label}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      {col.sourceKey}
                    </div>
                  </div>
                  <div className="self-center break-words font-mono text-xs text-foreground">
                    {inspectedRow[col.sourceKey] || (
                      <span className="text-muted-foreground/50 italic">Empty</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
