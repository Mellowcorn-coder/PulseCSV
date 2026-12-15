import type { FileIOAdapter } from './types';

class WebFileIOAdapter implements FileIOAdapter {
  async saveCsvFile(defaultFileName: string, csvContent: string): Promise<void> {
    // Include UTF-8 BOM so Excel / Numbers on macOS open Unicode CSVs cleanly
    const bom = '\uFEFF';
    const blob = new Blob([bom, csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', defaultFileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export const webFileIOAdapter = new WebFileIOAdapter();
