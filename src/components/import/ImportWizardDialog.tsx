import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  Loader2,
  UploadCloud,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { inferColumnMappings } from '@/engine/csvInference';
import { cn, formatBytes } from '@/lib/utils';
import {
  buildDatasetRecord,
  parseCsvInWorker,
  type ParsedCsvResult,
} from '@/services/csvImportService';
import type { ColumnMapping, DatasetRecord } from '@/types/dataset';
import { ColumnMapper } from './ColumnMapper';

interface ImportWizardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (dataset: DatasetRecord) => Promise<void> | void;
}

export function ImportWizardDialog({
  open,
  onOpenChange,
  onComplete,
}: ImportWizardDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [sourceTab, setSourceTab] = useState<'file' | 'paste'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [delimiter, setDelimiter] = useState<string>('auto');
  const [hasHeader, setHasHeader] = useState(true);

  const [parsed, setParsed] = useState<ParsedCsvResult | null>(null);
  const [datasetName, setDatasetName] = useState('');
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);

  const resetState = () => {
    setStep(1);
    setSourceTab('file');
    setIsDragging(false);
    setIsParsing(false);
    setIsSaving(false);
    setError(null);
    setSelectedFile(null);
    setPastedText('');
    setDelimiter('auto');
    setHasHeader(true);
    setParsed(null);
    setDatasetName('');
    setMappings([]);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetState();
    onOpenChange(nextOpen);
  };

  const runParse = async (opts: {
    file?: File | null;
    text?: string;
    delim?: string;
    header?: boolean;
  }) => {
    const file = opts.file ?? selectedFile;
    const text = opts.text ?? pastedText;
    const delim = opts.delim ?? delimiter;
    const header = opts.header ?? hasHeader;

    if (!file && !text.trim()) return;

    setIsParsing(true);
    setError(null);
    try {
      const result = await parseCsvInWorker({
        file: file ?? undefined,
        text: file ? undefined : text,
        delimiter: delim === 'auto' ? '' : delim === '\\t' ? '\t' : delim,
        hasHeader: header,
      });
      setParsed(result);
      setMappings(result.inferredMappings);
      if (file) {
        setDatasetName(file.name.replace(/\.[^.]+$/, ''));
      } else if (!datasetName) {
        setDatasetName(`Pasted Dataset (${new Date().toLocaleTimeString()})`);
      }
    } catch (err) {
      setParsed(null);
      setMappings([]);
      setError(err instanceof Error ? err.message : 'Unable to parse CSV input.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    void runParse({ file });
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    setIsSaving(true);
    try {
      const dataset = buildDatasetRecord({
        name: datasetName || 'Imported CSV',
        fileName: selectedFile?.name || `${datasetName || 'pasted-data'}.csv`,
        fileSize: selectedFile?.size ?? new Blob([pastedText]).size,
        delimiter: parsed.delimiter,
        hasHeader,
        headers: parsed.headers,
        rows: parsed.rows,
        mappings,
      });
      await onComplete(dataset);
      handleOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  const previewRows = parsed ? parsed.rows.slice(0, 8) : [];
  const activeFieldCount = mappings.filter((m) => m.role !== 'ignore').length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col overflow-hidden p-0 gap-0">
        {/* Header with Dribbble-style stepper */}
        <DialogHeader className="border-b px-6 py-4 bg-muted/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pr-8">
            <div>
              <DialogTitle>Import CSV Dataset</DialogTitle>
              <DialogDescription className="mt-1">
                Upload a CSV file, preview parsed rows, and map columns to dashboard roles.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors cursor-pointer',
                  step === 1
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                )}
              >
                {step > 1 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span>1</span>}
                Upload & Preview
              </button>
              <span className="text-muted-foreground">/</span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors',
                  step === 2
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                <span>2</span>
                Map Fields
              </span>
            </div>
          </div>
        </DialogHeader>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {step === 1 && (
            <>
              <Tabs
                value={sourceTab}
                onValueChange={(v) => setSourceTab(v as 'file' | 'paste')}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TabsList>
                    <TabsTrigger value="file" className="gap-1.5">
                      <UploadCloud className="h-3.5 w-3.5" />
                      Upload File
                    </TabsTrigger>
                    <TabsTrigger value="paste" className="gap-1.5">
                      <ClipboardPaste className="h-3.5 w-3.5" />
                      Paste CSV
                    </TabsTrigger>
                  </TabsList>

                  {/* Parsing options */}
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Delimiter</span>
                      <Select
                        value={delimiter}
                        onValueChange={(val) => {
                          setDelimiter(val);
                          if (selectedFile || pastedText.trim()) {
                            void runParse({ delim: val });
                          }
                        }}
                      >
                        <SelectTrigger className="w-[125px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Auto-detect</SelectItem>
                          <SelectItem value=",">Comma (,)</SelectItem>
                          <SelectItem value=";">Semicolon (;)</SelectItem>
                          <SelectItem value="\t">Tab (\t)</SelectItem>
                          <SelectItem value="|">Pipe (|)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                      <Checkbox
                        checked={hasHeader}
                        onCheckedChange={(checked) => {
                          const next = Boolean(checked);
                          setHasHeader(next);
                          if (selectedFile || pastedText.trim()) {
                            void runParse({ header: next });
                          }
                        }}
                      />
                      First row is header
                    </label>
                  </div>
                </div>

                <TabsContent value="file">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0] ?? null;
                      handleFileSelect(file);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors cursor-pointer',
                      isDragging
                        ? 'border-blue-500 bg-blue-500/5'
                        : 'border-border hover:border-primary/40 hover:bg-muted/30'
                    )}
                  >
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                      {isParsing ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <UploadCloud className="h-5 w-5" />
                      )}
                    </div>
                    {selectedFile ? (
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-foreground flex items-center justify-center gap-1.5">
                          <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                          {selectedFile.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatBytes(selectedFile.size)} · Click or drop another CSV to replace
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-foreground">
                          Drop your CSV file here, or <span className="text-blue-600 dark:text-blue-400 underline underline-offset-4">browse</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Processed locally in a Web Worker — supports .csv, .tsv up to 100k+ rows
                        </p>
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="paste" className="space-y-2.5">
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="date,category,revenue,orders&#10;2026-01-15,Enterprise,$1250,4&#10;2026-01-16,Growth,$299,1"
                    rows={5}
                    className="w-full rounded-xl border border-input bg-card p-3 font-mono text-xs shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!pastedText.trim() || isParsing}
                      onClick={() => void runParse({ file: null, text: pastedText })}
                    >
                      {isParsing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Parse Pasted CSV
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>

              {error && (
                <div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Data preview */}
              {parsed && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Data Preview (First {previewRows.length} of {parsed.rows.length.toLocaleString()} rows)
                      </h4>
                      <Badge variant="emerald">
                        {parsed.headers.length} columns detected
                      </Badge>
                      <Badge variant="outline">
                        Delimiter: {parsed.delimiter === '\t' ? 'Tab' : `"${parsed.delimiter}"`}
                      </Badge>
                    </div>
                    {parsed.errorsCount > 0 && (
                      <Badge variant="amber">{parsed.errorsCount} minor parse warnings</Badge>
                    )}
                  </div>

                  <div className="rounded-xl border overflow-x-auto max-h-60">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-muted/60 sticky top-0 border-b">
                        <tr>
                          <th className="px-3 py-2 font-mono text-[11px] text-muted-foreground w-10">
                            #
                          </th>
                          {parsed.headers.map((header) => (
                            <th
                              key={header}
                              className="px-3 py-2 font-medium text-foreground whitespace-nowrap"
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {previewRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-muted/30">
                            <td className="px-3 py-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                              {idx + 1}
                            </td>
                            {parsed.headers.map((header) => (
                              <td
                                key={header}
                                className="px-3 py-1.5 whitespace-nowrap max-w-[200px] truncate text-muted-foreground"
                                title={row[header]}
                              >
                                {row[header] || <span className="opacity-40">—</span>}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 2 && parsed && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Dataset Name</label>
                  <Input
                    value={datasetName}
                    onChange={(e) => setDatasetName(e.target.value)}
                    placeholder="e.g. Q4 Revenue Export"
                  />
                </div>
                <div className="flex items-end">
                  <div className="w-full rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground flex items-center justify-between">
                    <span>Ready to visualize</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {parsed.rows.length.toLocaleString()} rows · {activeFieldCount} active fields
                    </span>
                  </div>
                </div>
              </div>

              {activeFieldCount === 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  All columns are currently set to Ignore. Enable at least one field to build the dashboard.
                </div>
              )}

              <ColumnMapper
                mappings={mappings}
                onChange={setMappings}
                onResetAuto={() => setMappings(inferColumnMappings(parsed.headers, parsed.rows))}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t bg-muted/20 px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground">
            {step === 1
              ? 'Step 1 of 2 — Verify delimiter and column headers'
              : 'Step 2 of 2 — Customize roles, labels, and formats'}
          </div>
          <div className="flex items-center gap-2">
            {step === 2 && (
              <Button variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            )}
            {step === 1 ? (
              <Button disabled={!parsed || isParsing} onClick={() => setStep(2)}>
                Continue to Mapping
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                disabled={!parsed || activeFieldCount === 0 || isSaving}
                onClick={() => void handleConfirmImport()}
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Load Dashboard
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
