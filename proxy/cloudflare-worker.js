/**
 * Ready-to-deploy Cloudflare Worker (100,000 free requests/day) that holds
 * YOUR Gemini + OpenRouter API keys safely on the server so your app users
 * only sign in with Name + Email + Password and never need API keys.
 *
 * Includes an automatic Monthly Budget Guard:
 *   - Uses your Paid Gemini key (`gemini-4-hydrogen`) while estimated monthly
 *     spend is below MONTHLY_BUDGET_USD (default $9.00, keeping a $1 buffer
 *     under the $10/month Google AI Pro credits).
 *   - Once the monthly cap is reached, automatically switches to your
 *     Free-Tier Gemini key (Flash models) and/or OpenRouter free models for
 *     the rest of the calendar month, then resets automatically next month.
 *
 * Environment Secrets (set via `wrangler secret put` or Cloudflare Dashboard):
 *   GEMINI_API_KEY       - Paid Gemini API key (with your $10/mo Pro credits)
 *   GEMINI_FREE_API_KEY  - Separate $0 free-tier Gemini key (no billing attached)
 *   OPENROUTER_API_KEY   - Free key from https://openrouter.ai/keys (optional backup)
 *   ALLOWED_EMAILS       - Comma-separated approved user emails (recommended!)
 *
 * Optional Environment Variables (in wrangler.toml or Dashboard):
 *   MONTHLY_BUDGET_USD   - Monthly spend cap before switching to free tier (default "9.0")
 *   REQUIRE_ALLOWLIST    - Set "true" to reject all requests if ALLOWED_EMAILS is empty
 *
 * Optional KV Binding (recommended so monthly spend survives worker restarts):
 *   USAGE_KV             - Free Cloudflare KV namespace bound as USAGE_KV
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const PAID_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-2.5-flash'];
const FREE_GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash'];

// Conservative USD rates per 1M tokens so we switch to free tier slightly BEFORE $10.
const CONSERVATIVE_INPUT_USD_PER_M = 2.0;
const CONSERVATIVE_OUTPUT_USD_PER_M = 12.0;
const FALLBACK_COST_PER_SCAN_USD = 0.015;

// In-memory fallback counter when USAGE_KV is not yet bound.
const memoryMonthlySpend = new Map();

const PROMPT = [
  'You are an expert multilingual study-card analyzer for a Quizlet/Duolingo-style flashcard app.',
  'Carefully read the image — including messy human handwriting, slanted notebook photos, textbook pages, printed tables, or screenshots.',
  'Transcribe Kazakh Cyrillic letters (ә, ө, ү, ұ, қ, ғ, ң, һ, і) and Russian Cyrillic accurately.',
  'Handle 2-column (term — translation), 3-column (eng — pronunciation — kz/ru), and English-only vocab lists.',
  'SMART AUTO-COMPLETION:',
  '- ENG + RUS or ENG + KAZ written: keep the exact written translation in "translation". Keep written Cyrillic pronunciation in "pronunciation"; if missing, generate BOTH natural Cyrillic phonetic reading in "pronunciation" (e.g. "ризи́лиэнс") AND standard IPA in "pronunciationIpa" (e.g. "/rɪˈzɪlɪəns/"), and set "note" to "AI-completed: pronunciation".',
  '- Only ENG written: generate Russian + Kazakh translations separated by " / " (e.g. "устойчивость / төзімділік") in "translation", PLUS Cyrillic phonetic in "pronunciation" AND IPA in "pronunciationIpa", and set "note" to "AI-completed: RU + KZ + pronunciation".',
  '- Truly unreadable or cut-off text: never guess — put it in "skipped" with reason "unclear".',
  'STRICT SEPARATION: "pronunciation" must be Cyrillic phonetic ONLY (never IPA, leave empty for CLI commands); "pronunciationIpa" must be IPA ONLY; never mix pronunciation into "translation".',
  'STUDY ADAPTATION: For every card also output "matchText" (a compact 2-6 word summary <= 36 chars adapted for fast Matchmaking tiles when translation is a long definition) and "quizDistractors" (array of 3 plausible, tricky wrong answers in the EXACT SAME language, style, and approximate length as "translation" from the same topic so quizzes require careful reading).',
  'Return ONLY JSON: {"suggestedDeckTitle":"...","detectedLanguage":"Russian|Kazakh|English|Other","overallSummary":"...","warnings":[],"rawText":"...","cards":[{"term":"...","pronunciation":"Cyrillic phonetic","pronunciationIpa":"/IPA/","translation":"...","matchText":"short 2-6 word label","quizDistractors":["wrong 1","wrong 2","wrong 3"],"confidence":"high|medium|low","note":""}],"skipped":[{"rawText":"...","reason":"missing_translation|unclear|non_vocab","detail":"...","partialTerm":"","partialTranslation":""}]}',
].join('\n');

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function getCurrentMonthKey() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getMonthlyBudgetUsd(env) {
  const parsed = Number(env.MONTHLY_BUDGET_USD);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 9.0;
}

function parseAllowedEmails(env) {
  return String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

async function readMonthlySpend(env, monthKey) {
  const kvKey = `spend:${monthKey}`;
  if (env.USAGE_KV && typeof env.USAGE_KV.get === 'function') {
    const raw = await env.USAGE_KV.get(kvKey);
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }
  return memoryMonthlySpend.get(kvKey) || 0;
}

async function addMonthlySpend(env, monthKey, deltaUsd) {
  if (!Number.isFinite(deltaUsd) || deltaUsd <= 0) return;
  const kvKey = `spend:${monthKey}`;
  const current = await readMonthlySpend(env, monthKey);
  const next = Number((current + deltaUsd).toFixed(6));
  memoryMonthlySpend.set(kvKey, next);
  if (env.USAGE_KV && typeof env.USAGE_KV.put === 'function') {
    // Expire after 45 days so old months clean up automatically.
    await env.USAGE_KV.put(kvKey, String(next), { expirationTtl: 60 * 60 * 24 * 45 });
  }
}

function estimateGeminiCostUsd(usageMetadata) {
  if (!usageMetadata || typeof usageMetadata !== 'object') {
    return FALLBACK_COST_PER_SCAN_USD;
  }
  const inputTokens = Number(usageMetadata.promptTokenCount || 0);
  const outputTokens =
    Number(usageMetadata.candidatesTokenCount || 0) +
    Number(usageMetadata.thoughtsTokenCount || 0);
  if (inputTokens <= 0 && outputTokens <= 0) {
    return FALLBACK_COST_PER_SCAN_USD;
  }
  return (
    (inputTokens / 1_000_000) * CONSERVATIVE_INPUT_USD_PER_M +
    (outputTokens / 1_000_000) * CONSERVATIVE_OUTPUT_USD_PER_M
  );
}

async function callGeminiModels({ apiKey, models, base64, mimeType }) {
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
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
        return {
          modelUsed: model,
          rawJsonText: text,
          usageMetadata: data?.usageMetadata || null,
        };
      }
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const monthKey = getCurrentMonthKey();
    const monthlyBudgetUsd = getMonthlyBudgetUsd(env);
    const estimatedSpendUsd = await readMonthlySpend(env, monthKey);
    const budgetExceeded = estimatedSpendUsd >= monthlyBudgetUsd;
    const allowed = parseAllowedEmails(env);
    const requireAllowlist = String(env.REQUIRE_ALLOWLIST || '').toLowerCase() === 'true';

    if (request.method === 'GET') {
      return jsonRes({
        ok: true,
        service: 'flashcard-ai-proxy',
        month: monthKey,
        estimatedSpendUsd: Number(estimatedSpendUsd.toFixed(4)),
        monthlyBudgetUsd,
        mode: budgetExceeded ? 'free_tier_fallback' : 'paid',
        kvPersistent: Boolean(env.USAGE_KV),
        allowlistEnforced: allowed.length > 0 || requireAllowlist,
        allowedCount: allowed.length,
        paidGeminiConfigured: Boolean(env.GEMINI_API_KEY),
        freeGeminiConfigured: Boolean(env.GEMINI_FREE_API_KEY),
        openRouterConfigured: Boolean(env.OPENROUTER_API_KEY),
      });
    }

    if (request.method !== 'POST') {
      return jsonRes({ error: 'Method not allowed' }, 405);
    }

    const body = await request.json();
    const userEmail = String(body?.userEmail || '').trim().toLowerCase();

    if (requireAllowlist && allowed.length === 0) {
      return jsonRes(
        { error: 'Access allowlist is enabled on server, but ALLOWED_EMAILS is not configured yet.' },
        403
      );
    }

    if (allowed.length > 0 && (!userEmail || !allowed.includes(userEmail))) {
      return jsonRes(
        { error: `Email "${userEmail || 'unknown'}" is not approved yet. Ask the app owner for access.` },
        403
      );
    }

    const base64 = String(body?.base64 || '');
    const mimeType = String(body?.mimeType || 'image/jpeg');
    if (!base64) {
      return jsonRes({ error: 'Missing base64 image' }, 400);
    }

    // 1) Try Paid Gemini (gemini-4-hydrogen -> Flash) ONLY while under monthly budget cap.
    if (env.GEMINI_API_KEY && !budgetExceeded) {
      const paidResult = await callGeminiModels({
        apiKey: env.GEMINI_API_KEY,
        models: PAID_GEMINI_MODELS,
        base64,
        mimeType,
      });
      if (paidResult) {
        const costUsd = estimateGeminiCostUsd(paidResult.usageMetadata);
        await addMonthlySpend(env, monthKey, costUsd);
        return jsonRes({
          modelUsed: paidResult.modelUsed,
          tierUsed: 'paid',
          rawJsonText: paidResult.rawJsonText,
        });
      }
    }

    // 2) Auto-switch to Free-Tier Gemini key (no billing attached) once budget is reached or paid fails.
    if (env.GEMINI_FREE_API_KEY) {
      const freeResult = await callGeminiModels({
        apiKey: env.GEMINI_FREE_API_KEY,
        models: FREE_GEMINI_MODELS,
        base64,
        mimeType,
      });
      if (freeResult) {
        return jsonRes({
          modelUsed: `${freeResult.modelUsed} (free)`,
          tierUsed: 'free',
          rawJsonText: freeResult.rawJsonText,
        });
      }
    }

    // 3) Backup: Free OpenRouter vision models ($0).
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
          return jsonRes({
            modelUsed: 'openrouter/free',
            tierUsed: 'free',
            rawJsonText: text,
          });
        }
      }
    }

    if (budgetExceeded && !env.GEMINI_FREE_API_KEY && !env.OPENROUTER_API_KEY) {
      return jsonRes(
        {
          error:
            'Monthly paid budget cap reached and no free-tier fallback key (GEMINI_FREE_API_KEY or OPENROUTER_API_KEY) is configured.',
        },
        429
      );
    }

    return jsonRes({ error: 'No upstream AI model succeeded. Check server API keys.' }, 502);
  },
};
