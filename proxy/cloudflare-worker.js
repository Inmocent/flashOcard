/**
 * Ready-to-deploy Cloudflare Worker (100,000 free requests/day) that holds
 * YOUR single free Gemini + OpenRouter API keys safely on the server so your
 * app users only sign in with Name + Email + Password and never need API keys.
 *
 * Environment Secrets (set via `wrangler secret put` or Cloudflare Dashboard):
 *   GEMINI_API_KEY      - Free key from https://aistudio.google.com/apikey
 *   OPENROUTER_API_KEY  - Free key from https://openrouter.ai/keys (optional fallback)
 *   ALLOWED_EMAILS      - Optional comma-separated allowlist (leave empty to allow all)
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const PROMPT = [
  'You are an expert multilingual study-card extractor for a Quizlet/Duolingo-style flashcard app.',
  'Extract vocabulary pairs from the image. Handle both 2-column (term — translation) and 3-column (eng — spelling/pronunciation — kz/ru) layouts.',
  'Put English word in "term", optional spelling/IPA in "pronunciation", and Kazakh/Russian translation in "translation".',
  'Transcribe Kazakh Cyrillic (ә, ө, ү, ұ, қ, ғ, ң, һ, і) accurately. Put blurry/unpaired items in "skipped".',
  'Return ONLY JSON: {"suggestedDeckTitle":"...","detectedLanguage":"Russian|Kazakh|English|Other","overallSummary":"...","warnings":[],"rawText":"...","cards":[{"term":"...","pronunciation":"...","translation":"...","confidence":"high|medium|low","note":""}],"skipped":[{"rawText":"...","reason":"missing_translation|unclear|non_vocab","detail":"...","partialTerm":"","partialTranslation":""}]}',
].join('\n');

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'GET') {
      return jsonRes({
        ok: true,
        service: 'flashcard-ai-proxy',
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        openRouterConfigured: Boolean(env.OPENROUTER_API_KEY),
      });
    }

    if (request.method !== 'POST') {
      return jsonRes({ error: 'Method not allowed' }, 405);
    }

    const body = await request.json();
    const userEmail = String(body?.userEmail || '').trim().toLowerCase();

    if (env.ALLOWED_EMAILS) {
      const allowed = String(env.ALLOWED_EMAILS)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (allowed.length > 0 && !allowed.includes(userEmail)) {
        return jsonRes(
          { error: `Email "${userEmail}" is not approved yet. Ask the app owner for access.` },
          403
        );
      }
    }

    const base64 = String(body?.base64 || '');
    const mimeType = String(body?.mimeType || 'image/jpeg');
    if (!base64) {
      return jsonRes({ error: 'Missing base64 image' }, 400);
    }

    if (env.GEMINI_API_KEY) {
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            env.GEMINI_API_KEY
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: PROMPT },
                    { inlineData: { mimeType, data: base64 } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.15,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (text) {
            return jsonRes({ modelUsed: model, rawJsonText: text });
          }
        }
      }
    }

    if (env.OPENROUTER_API_KEY) {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'openrouter/free',
          temperature: 0.15,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: PROMPT },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType};base64,${base64}` },
                },
              ],
            },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content || '';
        if (text) {
          return jsonRes({ modelUsed: 'openrouter/free', rawJsonText: text });
        }
      }
    }

    return jsonRes({ error: 'No upstream AI model succeeded. Check server API keys.' }, 502);
  },
};
