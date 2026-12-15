import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Optional local AI proxy for PulseCSV.
 * - Keeps API keys strictly server-side in .env (never bundled into frontend JS).
 * - Receives ONLY dataset schema metadata (never raw CSV rows).
 * - Returns a structured query plan JSON executed deterministically by the client.
 */

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv();

const PORT = Number(process.env.AI_PROXY_PORT || 8787);
const HOST = '127.0.0.1';

function buildPrompt(question, schema) {
  return [
    'You are a CSV analytics query planner. Given a question and schema (no raw rows), output ONLY valid JSON:',
    '{"intent":"aggregate|rank_top|rank_bottom|trend|anomaly|correlation|summary","metricKey":"<columnKey or __count__>","aggregation":"sum|avg|min|max|count","groupByKey":"<optional columnKey>","dateKey":"<optional date columnKey>","secondMetricKey":"<optional metricKey>","granularity":"day|week|month","limit":5}',
    `Schema: ${JSON.stringify(schema)}`,
    `Question: ${question}`,
  ].join('\n');
}

function extractJson(text) {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) throw new Error('Model response did not contain JSON');
  return JSON.parse(match[0]);
}

async function callConfiguredProvider(question, schema) {
  const prompt = buildPrompt(question, schema);

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return { provider: `Gemini (${model})`, plan: extractJson(text) };
  }

  if (process.env.OPENAI_API_KEY) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    return { provider: `OpenAI (${model})`, plan: extractJson(text) };
  }

  throw new Error('No GEMINI_API_KEY or OPENAI_API_KEY configured in .env');
}

function isAllowedLocalOrigin(origin) {
  if (!origin) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && isAllowedLocalOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (origin && !isAllowedLocalOrigin(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Origin not allowed' }));
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && (req.url === '/health' || req.url === '/api/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        configured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY),
      })
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/api/ai/plan') {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 64_000) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Schema payload too large' }));
        return;
      }
    }

    try {
      const body = JSON.parse(raw);
      if (!body.question || !body.schema) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing question or schema' }));
        return;
      }
      const result = await callConfiguredProvider(body.question, body.schema);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Proxy error' }));
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`PulseCSV optional AI proxy listening at http://${HOST}:${PORT}`);
});
