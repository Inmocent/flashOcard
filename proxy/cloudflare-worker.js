/**
 * Ready-to-deploy Cloudflare Worker (100,000 free requests/day) that holds
 * YOUR Gemini + OpenRouter API keys safely on the server so your app users
 * only sign in with Name + Email + Password and never need API keys.
 *
 * Supports:
 *   - action: "analyze" (default)
 *       Multi-source extraction: photo, pdf, docx, text/md, web URL, YouTube URL
 *       Modes: "vocab" (language words) | "terminology" (terms + EN/RU/KZ defs + context)
 *       Grounding: "strict" (source-only) | "enrich" (source + AI knowledge)
 *   - action: "explain"
 *       NotebookLM-style grounded tutor explaining a card using the deck's source text.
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

const PAID_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
];
const FREE_GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash'];

const CONSERVATIVE_INPUT_USD_PER_M = 2.0;
const CONSERVATIVE_OUTPUT_USD_PER_M = 12.0;
const FALLBACK_COST_PER_SCAN_USD = 0.015;

const memoryMonthlySpend = new Map();

function buildExtractionPrompt({ extractionMode = 'vocab', grounding = 'enrich', existingTerms = [] }) {
  const dedupLine =
    Array.isArray(existingTerms) && existingTerms.length > 0
      ? `ALREADY IN DECK (DO NOT REPEAT THESE TERMS — extract only NEW terms not in this list): ${existingTerms
          .slice(0, 120)
          .join(', ')}`
      : '';

  const groundingLine =
    grounding === 'strict'
      ? 'STRICT SOURCE GROUNDING: Extract ONLY terms, definitions, and context explicitly supported by the provided source. Do not invent facts outside the source.'
      : 'SOURCE + AI ENRICHMENT: Use the provided source as primary truth, and enrich definitions with concise examples, natural translations, and helpful study context.';

  if (extractionMode === 'terminology') {
    return [
      'You are an expert NotebookLM-style study-card extractor for a terminology & concept flashcard app.',
      'Carefully read the provided source (text, article, PDF, DOCX, YouTube transcript, or photo of notes/textbook).',
      'Extract ALL meaningful terms, concepts, commands, acronyms, formulas, or technical definitions present in the source so the learner can review and uncheck any they do not need.',
      groundingLine,
      dedupLine,
      'FIELD RULES FOR TERMINOLOGY:',
      '- "term": The exact term, concept, or command (concise, e.g. "sudo su", "TCP Handshake", "Hemostasis").',
      '- "topic": Short 1-2 word category/topic tag (e.g. "Linux", "Networking", "Biology", "SQL").',
      '- "matchText": A compact 2-6 word Core Meaning summary (max 40 chars) shown as the bold headline on the card back and used in Match mode.',
      '- "translation": Clear, accurate full definition in ENGLISH (1-3 sentences).',
      '- "translationRu": Clear, natural translation of that full definition in RUSSIAN.',
      '- "translationKz": Clear, natural translation of that full definition in KAZAKH (accurate Kazakh Cyrillic: ә, ө, ү, ұ, қ, ғ, ң, һ, і).',
      '- "context": A concrete usage example, command example, or short contextual snippet from the source showing how the term is used.',
      '- "quizDistractors": Array of 3 plausible, tricky WRONG definitions in ENGLISH from the same domain/topic with similar length to "translation".',
      '- Leave "pronunciation" and "pronunciationIpa" empty unless it is a genuinely hard-to-pronounce word.',
      'Return ONLY valid JSON matching this exact schema:',
      '{"suggestedDeckTitle":"concise deck title from source","detectedLanguage":"English|Russian|Kazakh|Other","overallSummary":"2-3 sentence summary of the source and extracted terminology","warnings":[],"rawText":"short key excerpt of source","cards":[{"term":"...","topic":"...","matchText":"short 2-6 word core meaning","translation":"Full English definition","translationRu":"Полное определение на русском","translationKz":"Қазақша толық анықтама","context":"Practical example or source context","quizDistractors":["wrong def 1","wrong def 2","wrong def 3"],"confidence":"high|medium|low","note":""}],"skipped":[{"rawText":"...","reason":"missing_translation|unclear|non_vocab","detail":"...","partialTerm":"","partialTranslation":""}]}',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    'You are an expert multilingual study-card analyzer for a Quizlet/Duolingo-style flashcard app.',
    'Carefully read the source — including messy handwriting, slanted notebook photos, textbook pages, PDFs, articles, transcripts, or pasted notes.',
    'Extract ALL useful vocabulary pairs or study words so the learner can review and uncheck any they do not need.',
    'Transcribe Kazakh Cyrillic letters (ә, ө, ү, ұ, қ, ғ, ң, һ, і) and Russian Cyrillic accurately.',
    groundingLine,
    dedupLine,
    'Handle 2-column (term — translation), 3-column (eng — pronunciation — kz/ru), English-only vocab lists, and vocabulary embedded in articles/transcripts.',
    'SMART AUTO-COMPLETION:',
    '- ENG + RUS or ENG + KAZ written: keep the exact written translation in "translation". Keep written Cyrillic pronunciation in "pronunciation"; if missing, generate BOTH natural Cyrillic phonetic reading in "pronunciation" (e.g. "ризи́лиэнс") AND standard IPA in "pronunciationIpa" (e.g. "/rɪˈzɪlɪəns/"), and set "note" to "AI-completed: pronunciation".',
    '- Only ENG written (or English article/transcript): generate Russian + Kazakh translations separated by " / " (e.g. "устойчивость / төзімділік") in "translation", PLUS Cyrillic phonetic in "pronunciation" AND IPA in "pronunciationIpa", and set "note" to "AI-completed: RU + KZ + pronunciation".',
    '- Truly unreadable or cut-off text: never guess — put it in "skipped" with reason "unclear".',
    'STRICT SEPARATION: "pronunciation" must be Cyrillic phonetic ONLY (never IPA, leave empty for CLI commands); "pronunciationIpa" must be IPA ONLY; never mix pronunciation into "translation".',
    'STUDY ADAPTATION: For every card also output "matchText" (a compact 2-6 word summary <= 36 chars adapted for fast Matchmaking tiles when translation is a long definition), optional "context" (short example sentence from source), and "quizDistractors" (array of 3 plausible, tricky wrong answers in the EXACT SAME language, style, and approximate length as "translation" from the same topic).',
    'Return ONLY JSON: {"suggestedDeckTitle":"...","detectedLanguage":"Russian|Kazakh|English|Other","overallSummary":"...","warnings":[],"rawText":"...","cards":[{"term":"...","pronunciation":"Cyrillic phonetic","pronunciationIpa":"/IPA/","translation":"...","context":"optional example sentence","matchText":"short 2-6 word label","quizDistractors":["wrong 1","wrong 2","wrong 3"],"confidence":"high|medium|low","note":""}],"skipped":[{"rawText":"...","reason":"missing_translation|unclear|non_vocab","detail":"...","partialTerm":"","partialTranslation":""}]}',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildExplainPrompt({ term, definition, context, sourceTitle, sourceText, appLanguage }) {
  const replyLang = appLanguage === 'Русский' ? 'Russian' : 'English';
  return [
    `You are a concise NotebookLM study tutor. Reply in ${replyLang}.`,
    `Explain the term "${term}" clearly and intuitively so the student remembers it.`,
    definition ? `Current card definition: ${definition}` : '',
    context ? `Card context: ${context}` : '',
    sourceTitle ? `Attached source title: ${sourceTitle}` : '',
    sourceText ? `Attached source excerpt:\n"""\n${String(sourceText).slice(0, 12000)}\n"""` : '',
    'Ground your explanation in the attached source when provided. If the source does not cover it, say so briefly and explain accurately.',
    'Return ONLY valid JSON: {"explanation":"2-4 clear sentences","example":"1 concrete real-world example or analogy","sourceQuote":"brief relevant note or quote from the source (or empty string)"}',
  ]
    .filter(Boolean)
    .join('\n');
}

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

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function extractYouTubeVideoId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return u.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        return parts[1] || null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchYouTubeSource(rawUrl, videoId) {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
  const res = await fetch(watchUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch YouTube video (${res.status}).`);
  }
  const html = await res.text();
  const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
  const title = decodeHtmlEntities((titleMatch?.[1] || `YouTube (${videoId})`).replace(/\s*-\s*YouTube\s*$/i, '')).trim();

  // Attempt to extract captionTracks from ytInitialPlayerResponse
  let transcript = '';
  const tracksMatch = /"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"audioTracks"/i.exec(html) ||
    /"captionTracks"\s*:\s*(\[[\s\S]*?\])/i.exec(html);
  if (tracksMatch?.[1]) {
    try {
      const tracks = JSON.parse(tracksMatch[1]);
      if (Array.isArray(tracks) && tracks.length > 0) {
        const preferred =
          tracks.find((t) => String(t?.languageCode || '').startsWith('en')) ||
          tracks.find((t) => String(t?.languageCode || '').startsWith('ru')) ||
          tracks[0];
        if (preferred?.baseUrl) {
          const capRes = await fetch(preferred.baseUrl);
          if (capRes.ok) {
            const capXml = await capRes.text();
            transcript = decodeHtmlEntities(
              capXml
                .replace(/<\/text>/gi, '\n')
                .replace(/<[^>]+>/g, ' ')
            )
              .replace(/[ \t]+/g, ' ')
              .replace(/\n{2,}/g, '\n')
              .trim();
          }
        }
      }
    } catch {
      // Fall back to description below
    }
  }

  let description = '';
  const descMatch = /"shortDescription"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(html);
  if (descMatch?.[1]) {
    try {
      description = JSON.parse(`"${descMatch[1]}"`);
    } catch {
      description = descMatch[1];
    }
  }

  const combined = transcript
    ? `YouTube Video: ${title}\n\nTranscript:\n${transcript}`
    : `YouTube Video: ${title}\n\nDescription:\n${description || '(No public captions or description found — paste transcript if needed.)'}`;

  return {
    sourceTitle: title || rawUrl,
    sourceText: combined.slice(0, 32000),
    sourceKind: 'youtube',
  };
}

async function fetchWebUrlSource(rawUrl) {
  const ytId = extractYouTubeVideoId(rawUrl);
  if (ytId) {
    return fetchYouTubeSource(rawUrl, ytId);
  }

  const res = await fetch(rawUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; FLashCardBot/1.0)',
      Accept: 'text/html, text/plain, application/json;q=0.9',
    },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch URL (${res.status}).`);
  }
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text();

  if (!contentType.includes('html')) {
    return {
      sourceTitle: new URL(rawUrl).hostname,
      sourceText: raw.slice(0, 32000),
      sourceKind: 'url',
    };
  }

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
  const title = decodeHtmlEntities(titleMatch?.[1] || new URL(rawUrl).hostname)
    .replace(/\s+/g, ' ')
    .trim();

  const cleaned = decodeHtmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<(?:p|div|h[1-6]|li|tr|br)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    sourceTitle: title || rawUrl,
    sourceText: cleaned.slice(0, 32000),
    sourceKind: 'url',
  };
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function inflateRaw(compressedBytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new TextDecoder('utf-8').decode(ab);
}

/**
 * Pure Web-API DOCX text extractor (finds word/document.xml inside ZIP).
 */
async function extractDocxTextFromBase64(base64) {
  const bytes = base64ToUint8Array(base64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid DOCX archive (missing ZIP directory).');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let e = 0; e < cdEntries; e++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    if (fileName === 'word/document.xml') {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compressedSize);

      let xmlText = '';
      if (compressionMethod === 0) {
        xmlText = decoder.decode(slice);
      } else if (compressionMethod === 8) {
        xmlText = await inflateRaw(slice);
      } else {
        throw new Error(`Unsupported DOCX compression method (${compressionMethod}).`);
      }

      return decodeHtmlEntities(
        xmlText
          .replace(/<\/w:p>/gi, '\n')
          .replace(/<w:tab\/>/gi, ' ')
          .replace(/<w:br[^>]*\/>/gi, '\n')
          .replace(/<[^>]+>/g, '')
      )
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 32000);
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error('Could not find word/document.xml inside DOCX file.');
}

async function callGeminiParts({ apiKey, models, parts }) {
  const errors = [];
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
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
          ok: true,
          modelUsed: model,
          rawJsonText: text,
          usageMetadata: data?.usageMetadata || null,
        };
      }
      errors.push(`${model}: empty response`);
    } else {
      try {
        const errJson = await res.json();
        errors.push(`${model} (${res.status}): ${errJson?.error?.message || res.statusText}`);
      } catch {
        errors.push(`${model} (${res.status})`);
      }
    }
  }
  return { ok: false, error: errors.join('; ') };
}

async function callWithBudgetGuard({ env, monthKey, budgetExceeded, parts, openRouterContent }) {
  const errors = [];
  if (env.GEMINI_API_KEY && !budgetExceeded) {
    const paidResult = await callGeminiParts({
      apiKey: env.GEMINI_API_KEY,
      models: PAID_GEMINI_MODELS,
      parts,
    });
    if (paidResult.ok) {
      const costUsd = estimateGeminiCostUsd(paidResult.usageMetadata);
      await addMonthlySpend(env, monthKey, costUsd);
      return {
        ok: true,
        modelUsed: paidResult.modelUsed,
        tierUsed: 'paid',
        rawJsonText: paidResult.rawJsonText,
      };
    }
    if (paidResult.error) errors.push(`Paid Gemini: ${paidResult.error}`);
  }

  if (env.GEMINI_FREE_API_KEY) {
    const freeResult = await callGeminiParts({
      apiKey: env.GEMINI_FREE_API_KEY,
      models: FREE_GEMINI_MODELS,
      parts,
    });
    if (freeResult.ok) {
      return {
        ok: true,
        modelUsed: `${freeResult.modelUsed} (free)`,
        tierUsed: 'free',
        rawJsonText: freeResult.rawJsonText,
      };
    }
    if (freeResult.error) errors.push(`Free Gemini: ${freeResult.error}`);
  }

  if (env.OPENROUTER_API_KEY && openRouterContent) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'openrouter/free',
        temperature: 0.15,
        messages: [{ role: 'user', content: openRouterContent }],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || '';
      if (text) {
        return {
          ok: true,
          modelUsed: 'openrouter/free',
          tierUsed: 'free',
          rawJsonText: text,
        };
      }
    } else {
      errors.push(`OpenRouter (${res.status})`);
    }
  }

  return { ok: false, error: errors.join(' | ') || 'No upstream AI model succeeded. Check server API keys.' };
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
        version: '2.0-notebook',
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

    const action = String(body?.action || 'analyze').toLowerCase();

    // --- ACTION: EXPLAIN (NotebookLM card tutor) ---
    if (action === 'explain') {
      const term = String(body?.term || '').trim();
      if (!term) {
        return jsonRes({ error: 'Missing term to explain' }, 400);
      }
      const prompt = buildExplainPrompt({
        term,
        definition: body?.definition,
        context: body?.context,
        sourceTitle: body?.sourceTitle,
        sourceText: body?.sourceText,
        appLanguage: body?.appLanguage,
      });

      const result = await callWithBudgetGuard({
        env,
        monthKey,
        budgetExceeded,
        parts: [{ text: prompt }],
        openRouterContent: prompt,
      });

      if (!result.ok) {
        return jsonRes({ error: result.error }, 502);
      }
      return jsonRes(result);
    }

    // --- ACTION: ANALYZE (Multi-source extraction) ---
    const extractionMode = body?.extractionMode === 'terminology' ? 'terminology' : 'vocab';
    const grounding = body?.grounding === 'strict' ? 'strict' : 'enrich';
    const existingTerms = Array.isArray(body?.existingTerms) ? body.existingTerms : [];
    const prompt = buildExtractionPrompt({ extractionMode, grounding, existingTerms });

    let sourceKind = String(body?.sourceKind || '').toLowerCase();
    const base64 = String(body?.base64 || '');
    const mimeType = String(body?.mimeType || 'image/jpeg');
    const rawTextInput = String(body?.text || '').trim();
    const urlInput = String(body?.url || '').trim();
    const fileName = String(body?.fileName || '').trim();

    if (!sourceKind) {
      if (urlInput) sourceKind = 'url';
      else if (base64 && mimeType.includes('pdf')) sourceKind = 'pdf';
      else if (base64 && (mimeType.includes('wordprocessingml') || fileName.toLowerCase().endsWith('.docx'))) {
        sourceKind = 'docx';
      } else if (base64) sourceKind = 'photo';
      else if (rawTextInput) sourceKind = 'text';
    }

    let parts = [];
    let openRouterContent = null;
    let sourceTitle = fileName || 'Source';
    let sourceText = rawTextInput.slice(0, 24000);

    try {
      if (sourceKind === 'url' || sourceKind === 'youtube') {
        if (!urlInput) return jsonRes({ error: 'Missing URL' }, 400);
        const fetched = await fetchWebUrlSource(urlInput);
        sourceKind = fetched.sourceKind;
        sourceTitle = fetched.sourceTitle;
        sourceText = fetched.sourceText;
        const fullPrompt = `${prompt}\n\nSOURCE TITLE: ${sourceTitle}\nSOURCE CONTENT:\n"""\n${sourceText}\n"""`;
        parts = [{ text: fullPrompt }];
        openRouterContent = fullPrompt;
      } else if (sourceKind === 'docx') {
        if (!base64) return jsonRes({ error: 'Missing DOCX file data' }, 400);
        sourceTitle = fileName || 'Document.docx';
        sourceText = await extractDocxTextFromBase64(base64);
        const fullPrompt = `${prompt}\n\nSOURCE TITLE: ${sourceTitle}\nSOURCE CONTENT:\n"""\n${sourceText}\n"""`;
        parts = [{ text: fullPrompt }];
        openRouterContent = fullPrompt;
      } else if (sourceKind === 'pdf') {
        if (!base64) return jsonRes({ error: 'Missing PDF file data' }, 400);
        sourceTitle = fileName || 'Document.pdf';
        parts = [
          { text: prompt },
          { inlineData: { mimeType: 'application/pdf', data: base64 } },
        ];
        openRouterContent = null; // OpenRouter free vision does not accept raw PDFs
      } else if (sourceKind === 'photo') {
        if (!base64) return jsonRes({ error: 'Missing base64 image' }, 400);
        sourceTitle = fileName || 'Scanned Photo';
        parts = [
          { text: prompt },
          { inlineData: { mimeType, data: base64 } },
        ];
        openRouterContent = [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
        ];
      } else if (sourceKind === 'text' || sourceKind === 'file') {
        if (!rawTextInput) return jsonRes({ error: 'Missing text content' }, 400);
        sourceTitle = fileName || 'Pasted Notes';
        sourceText = rawTextInput.slice(0, 32000);
        const fullPrompt = `${prompt}\n\nSOURCE TITLE: ${sourceTitle}\nSOURCE CONTENT:\n"""\n${sourceText}\n"""`;
        parts = [{ text: fullPrompt }];
        openRouterContent = fullPrompt;
      } else {
        return jsonRes({ error: 'Unsupported or empty source payload' }, 400);
      }
    } catch (err) {
      return jsonRes(
        { error: err instanceof Error ? err.message : 'Failed to process source' },
        400
      );
    }

    const result = await callWithBudgetGuard({
      env,
      monthKey,
      budgetExceeded,
      parts,
      openRouterContent,
    });

    if (result.ok) {
      return jsonRes({
        ...result,
        sourceKind,
        sourceTitle,
        sourceText: sourceText.slice(0, 24000),
      });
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

    return jsonRes({ error: result.error || 'No upstream AI model succeeded. Check server API keys.' }, 502);
  },
};
