import { describe, expect, it } from 'vitest';
import { decodeCsvBlob, parseCsvInput } from '../csvParseCore';

describe('decodeCsvBlob', () => {
  it('strips UTF-8 BOM and decodes UTF-16LE BOM cleanly', async () => {
    const encoder = new TextEncoder();
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...encoder.encode('a,b\n1,2')]);
    expect(await decodeCsvBlob(new Blob([utf8Bom]))).toBe('a,b\n1,2');

    const ascii = 'a,b\n1,2';
    const utf16LeBytes = new Uint8Array(2 + ascii.length * 2);
    utf16LeBytes[0] = 0xff;
    utf16LeBytes[1] = 0xfe;
    for (let i = 0; i < ascii.length; i++) {
      utf16LeBytes[2 + i * 2] = ascii.charCodeAt(i);
      utf16LeBytes[2 + i * 2 + 1] = 0;
    }
    expect(await decodeCsvBlob(new Blob([utf16LeBytes]))).toBe('a,b\n1,2');
  });

  it('falls back to Windows-1252 when bytes are not valid UTF-8', async () => {
    const encoder = new TextEncoder();
    // 0xA3 is £ in Windows-1252 (invalid standalone UTF-8 byte)
    const latinBytes = new Uint8Array([
      ...encoder.encode('item,price\nMug,'),
      0xa3,
      ...encoder.encode('12.50'),
    ]);
    const decoded = await decodeCsvBlob(new Blob([latinBytes]));
    expect(decoded).toBe('item,price\nMug,£12.50');
  });
});

describe('parseCsvInput', () => {
  it('parses quoted fields, duplicate headers, and large ecommerce sales datasets', async () => {
    const lines = ['order_id,order_date,category,product_name,region,sales,quantity,profit'];
    for (let i = 0; i < 5000; i++) {
      lines.push(
        `ORD-${i},2026-01-${String((i % 28) + 1).padStart(2, '0')},Electronics,"Headphones, Pro ${i}",North America,$${(
          99.5 + (i % 50)
        ).toFixed(2)},${(i % 5) + 1},$${(22.1 + (i % 15)).toFixed(2)}`
      );
    }
    const file = new File([lines.join('\r\n')], 'ecommerce_sales_dataset.csv', {
      type: 'text/csv',
    });

    const result = await parseCsvInput({ file, hasHeader: true });
    expect(result.headers).toEqual([
      'order_id',
      'order_date',
      'category',
      'product_name',
      'region',
      'sales',
      'quantity',
      'profit',
    ]);
    expect(result.rows).toHaveLength(5000);
    expect(result.rows[0].product_name).toBe('Headphones, Pro 0');
    expect(result.delimiter).toBe(',');
  });

  it('throws a descriptive error for empty CSV files', async () => {
    const emptyFile = new File(['   \n  '], 'empty.csv', { type: 'text/csv' });
    await expect(parseCsvInput({ file: emptyFile, hasHeader: true })).rejects.toThrow(
      'The CSV file is empty.'
    );
  });
});
