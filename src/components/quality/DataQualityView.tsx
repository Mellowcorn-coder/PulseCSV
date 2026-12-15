import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Undo2,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  previewCleaningOperation,
  type CleaningOperation,
  type CleaningPreviewResult,
} from '@/engine/dataCleaner';
import type { DataQualityReport, QualitySeverity } from '@/engine/dataQuality';
import { cn } from '@/lib/utils';
import type { DatasetRecord } from '@/types/dataset';

interface DataQualityViewProps {
  dataset: DatasetRecord;
  report: DataQualityReport;
  onApplyCleaning: (op: CleaningOperation) => Promise<void> | void;
  onUndoCleaning: () => Promise<void> | void;
  onRevertOriginal: () => Promise<void> | void;
}

const SEVERITY_BADGE: Record<
  QualitySeverity,
  { label: string; variant: 'amber' | 'blue' | 'secondary'; className?: string }
> = {
  high: {
    label: 'High',
    variant: 'amber',
    className: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25',
  },
  medium: { label: 'Medium', variant: 'amber' },
  low: { label: 'Low', variant: 'secondary' },
};

export function DataQualityView({
  dataset,
  report,
  onApplyCleaning,
  onUndoCleaning,
  onRevertOriginal,
}: DataQualityViewProps) {
  const [pendingOp, setPendingOp] = useState<CleaningOperation | null>(null);
  const [preview, setPreview] = useState<CleaningPreviewResult | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const history = dataset.cleaningHistory ?? [];
  const hasOriginalSnapshot = Boolean(dataset.originalRows);

  const openPreview = (op: CleaningOperation) => {
    const result = previewCleaningOperation(dataset, op);
    setPendingOp(op);
    setPreview(result);
  };

  const confirmApply = async () => {
    if (!pendingOp) return;
    setIsApplying(true);
    try {
      await onApplyCleaning(pendingOp);
      setPendingOp(null);
      setPreview(null);
    } finally {
      setIsApplying(false);
    }
  };

  const scoreTone =
    report.healthScore >= 90
      ? 'text-emerald-600 dark:text-emerald-400'
      : report.healthScore >= 70
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  return (
    <div className="space-y-5">
      {/* Top summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Dataset Health Score</span>
              <ShieldAlert className="h-4 w-4 opacity-70" />
            </div>
            <div className={cn('mt-2 text-3xl font-bold tabular-nums', scoreTone)}>
              {report.healthScore}
              <span className="text-sm font-normal text-muted-foreground"> / 100</span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {report.totalIssues === 0
                ? 'No structural quality issues found'
                : `${report.totalIssues} issue${report.totalIssues === 1 ? '' : 's'} detected`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Issues Detected</span>
              <AlertTriangle className="h-4 w-4 opacity-70" />
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">
              {report.totalIssues}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Across {report.affectedColumnsCount} of {report.columnCount} columns
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Affected Records</span>
              <Info className="h-4 w-4 opacity-70" />
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">
              {report.affectedRecordsEstimate.toLocaleString()}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {report.rowCount > 0
                ? `${((report.affectedRecordsEstimate / report.rowCount) * 100).toFixed(1)}% of ${report.rowCount.toLocaleString()} rows`
                : '0 rows'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex flex-col justify-between h-full">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Cleaning Revisions</span>
              <History className="h-4 w-4 opacity-70" />
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{history.length}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1"
                disabled={history.length === 0}
                onClick={() => void onUndoCleaning()}
              >
                <Undo2 className="h-3 w-3" />
                Undo
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1"
                disabled={!hasOriginalSnapshot || history.length === 0}
                onClick={() => void onRevertOriginal()}
              >
                <RotateCcw className="h-3 w-3" />
                Revert Original
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Quality Issues Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Detected Data Quality Issues</CardTitle>
              <CardDescription className="mt-1">
                Preview any suggested fix before applying. Original imported records are preserved for instant undo.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="text-xs gap-1.5"
              onClick={() => openPreview({ type: 'trim_whitespace' })}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preview Whitespace Cleanup
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {report.issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
              <p className="text-sm font-medium">Dataset Looks Clean</p>
              <p className="mt-1 text-xs text-muted-foreground max-w-md">
                No missing values, duplicate records, invalid dates, malformed numeric entries, or empty columns were detected.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {report.issues.map((issue) => {
                const sev = SEVERITY_BADGE[issue.severity];
                return (
                  <div
                    key={issue.id}
                    className="rounded-xl border bg-card p-4 transition-colors hover:bg-muted/20"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={sev.variant} className={sev.className}>
                            {sev.label}
                          </Badge>
                          <span className="text-sm font-semibold">{issue.title}</span>
                          {issue.columnLabel && (
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {issue.columnLabel}
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {issue.affectedCount.toLocaleString()} affected (
                            {issue.affectedPercent.toFixed(1)}%)
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {issue.explanation}
                        </p>
                        {issue.samples.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] text-muted-foreground">Samples:</span>
                            {issue.samples.map((s, idx) => (
                              <span
                                key={idx}
                                className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {issue.suggestedFixes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {issue.suggestedFixes.map((fix) => (
                            <Button
                              key={`${issue.id}-${fix.actionType}-${fix.strategy ?? ''}`}
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs gap-1.5"
                              onClick={() =>
                                openPreview({
                                  type: fix.actionType,
                                  columnKey: fix.columnKey,
                                  strategy: fix.strategy,
                                })
                              }
                            >
                              <Wrench className="h-3.5 w-3.5" />
                              {fix.label}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cleaning history audit trail */}
      {history.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              Applied Cleaning Steps ({history.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {[...history].reverse().map((entry, idx) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    #{history.length - idx}
                  </Badge>
                  <span className="font-medium text-foreground">{entry.summary}</span>
                </div>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {new Date(entry.appliedAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Preview Cleaning Operation Dialog */}
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreview(null);
            setPendingOp(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Preview Cleaning Operation</DialogTitle>
            <DialogDescription>
              Review the exact changes before modifying your working dataset. You can undo anytime.
            </DialogDescription>
          </DialogHeader>

          {preview && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/40 p-3.5 text-xs space-y-1">
                <div className="font-semibold text-foreground">{preview.summary}</div>
                <div className="text-muted-foreground tabular-nums">
                  Affected rows: {preview.affectedRows.toLocaleString()}
                  {preview.removedRows > 0 &&
                    ` · Rows removed: ${preview.removedRows.toLocaleString()}`}
                  {preview.removedColumns.length > 0 &&
                    ` · Columns dropped: ${preview.removedColumns.join(', ')}`}
                </div>
              </div>

              {preview.sampleDiffs.length > 0 ? (
                <div className="rounded-lg border overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-muted/60 border-b">
                      <tr>
                        <th className="px-3 py-2 font-medium w-16">Row</th>
                        <th className="px-3 py-2 font-medium">Column</th>
                        <th className="px-3 py-2 font-medium">Before</th>
                        <th className="px-3 py-2 font-medium">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {preview.sampleDiffs.map((diff, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-mono text-muted-foreground tabular-nums">
                            #{diff.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-mono">{diff.column}</td>
                          <td className="px-3 py-2 text-muted-foreground line-through">
                            {diff.before}
                          </td>
                          <td className="px-3 py-2 font-medium text-emerald-600 dark:text-emerald-400">
                            {diff.after}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground py-2">
                  No records require changes for this operation.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreview(null);
                    setPendingOp(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  disabled={
                    isApplying ||
                    (preview.affectedRows === 0 && preview.removedColumns.length === 0)
                  }
                  onClick={() => void confirmApply()}
                >
                  Apply Fix
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
