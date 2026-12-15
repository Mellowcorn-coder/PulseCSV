const MAX_BODY_BYTES = 64_000;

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
  if (!match) {
    throw new Error('Model response did not contain valid JSON');
  }
  return JSON.parse(match[0]);
}

async function callConfiguredProvider(question, schema) {
  const prompt = buildPrompt(question, schema);

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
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
    if (!res.ok) {
      throw new Error(`Gemini upstream returned HTTP ${res.status}`);
    }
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
    if (!res.ok) {
      throw new Error(`OpenAI upstream returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    return { provider: `OpenAI (${model})`, plan: extractJson(text) };
  }

  return null;
}

export async function POST(request) {
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return Response.json(
        { error: 'Schema payload exceeds 64 KB limit.' },
        { status: 413 }
      );
    }

    const body = JSON.parse(rawText);
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    const schema = body?.schema;

    if (!question || !schema || !Array.isArray(schema.columns)) {
      return Response.json(
        { error: 'Invalid request: missing question or schema.columns.' },
        { status: 400 }
      );
    }

    // Enforce schema-only privacy: only forward compact column metadata, never raw rows
    const sanitizedSchema = {
      rowCount: Number(schema.rowCount) || 0,
      columns: schema.columns.slice(0, 100).map((col) => ({
        key: String(col.key || ''),
        label: String(col.label || ''),
        role: String(col.role || ''),
        format: String(col.format || ''),
        defaultAggregation: String(col.defaultAggregation || ''),
        uniqueCount: Number(col.uniqueCount) || 0,
      })),
    };

    const result = await callConfiguredProvider(question, sanitizedSchema);
    if (!result) {
      return Response.json(
        {
          error:
            'No GEMINI_API_KEY or OPENAI_API_KEY is configured in Vercel Environment Variables. Using the Local Deterministic Engine instead.',
        },
        { status: 503 }
      );
    }

    return Response.json(result);
  } catch (err) {
    console.error('PulseCSV /api/ai/plan error:', err instanceof Error ? err.message : err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Unable to generate AI query plan.' },
      { status: 500 }
    );
  }
}
