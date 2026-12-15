export async function GET() {
  return Response.json({
    ok: true,
    configured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY),
    provider: process.env.GEMINI_API_KEY
      ? 'gemini'
      : process.env.OPENAI_API_KEY
        ? 'openai'
        : null,
  });
}
