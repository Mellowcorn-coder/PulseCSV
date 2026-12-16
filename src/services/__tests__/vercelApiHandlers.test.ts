import { describe, expect, it } from 'vitest';
// @ts-expect-error JS serverless handler tested directly
import { GET as healthGet } from '../../../api/health.js';
// @ts-expect-error JS serverless handler tested directly
import { POST as planPost } from '../../../api/ai/plan.js';

describe('Vercel Serverless AI Handlers', () => {
  it('returns health status without exposing secrets', async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; configured: boolean };
    expect(json.ok).toBe(true);
    expect(typeof json.configured).toBe('boolean');
  });

  it('validates payload and returns 400 on malformed request', async () => {
    const req = new Request('https://example.com/api/ai/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '' }),
    });
    const res = await planPost(req);
    expect(res.status).toBe(400);
  });

  it('rejects oversized payloads (> 64 KB) with 413', async () => {
    const huge = 'x'.repeat(65_000);
    const req = new Request('https://example.com/api/ai/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: huge,
    });
    const res = await planPost(req);
    expect(res.status).toBe(413);
  });

  it('returns 503 with helpful message when no cloud API key env var is set', async () => {
    const origGemini = process.env.GEMINI_API_KEY;
    const origOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const req = new Request('https://example.com/api/ai/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: 'Which region has the highest sales?',
          schema: {
            rowCount: 10,
            columns: [{ key: 'region', label: 'Region', role: 'category', format: 'text', defaultAggregation: 'count', uniqueCount: 4 }],
          },
        }),
      });
      const res = await planPost(req);
      expect(res.status).toBe(503);
      const json = (await res.json()) as { error: string };
      expect(json.error).toContain('Local Deterministic Engine');
    } finally {
      if (origGemini) process.env.GEMINI_API_KEY = origGemini;
      if (origOpenAi) process.env.OPENAI_API_KEY = origOpenAi;
    }
  });
});
