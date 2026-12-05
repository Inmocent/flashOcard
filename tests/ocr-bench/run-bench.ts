/**
 * OCR benchmark for the FlashCard scan pipeline.
 *
 * Modes:
 *   --mode baseline  current app pipeline: eng+rus, default PSM, text output only, current parser
 *   --mode improved  candidate pipeline: configurable langs/PSM, blocks output, preprocessed images
 *
 * Flags:
 *   --langs eng+rus+kaz   OCR language packs
 *   --psm 6               Tesseract page segmentation mode
 *   --pre                 use the *-pre.jpg (preprocessed) corpus images
 *   --suffix -improved    appended to the printed report label
 *
 * Run (from repo root):
 *   npx tsc tests/ocr-bench/run-bench.ts --module commonjs --moduleResolution node \
 *     --target es2022 --esModuleInterop --skipLibCheck --strict --outDir .test-dist/ocr-bench
 *   node .test-dist/ocr-bench/tests/ocr-bench/run-bench.js --mode baseline
 */

import { createWorker, PSM } from 'tesseract.js';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  buildReportFromText,
  ParseLinesExtra,
} from '../../src/utils/reportParser';

const BENCH_DIR = join(process.cwd(), 'tests', 'ocr-bench');
const IMAGES_DIR = join(BENCH_DIR, 'images');

type Pair = { term: string; translation: string };
type Entry = { name: string; template: string; variant: string; pairs: Pair[] };

type OcrLine = { text: string; confidence: number };

function parseArgs(): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function letters(value: string): string {
  return value.toLowerCase().replace(/[^a-zа-яәөүұқғңһіё]/gi, '');
}

function similarity(a: string, b: string): number {
  const x = letters(a);
  const y = letters(b);
  if (!x || !y) return 0;
  const dist = levenshtein(x, y);
  return 1 - dist / Math.max(x.length, y.length);
}

/** Recall: fraction of ground-truth pairs present among candidates (either side fuzzy-matched). */
function scorePairs(pairs: Pair[], candidates: Array<{ term: string; translation: string }>) {
  let matched = 0;
  for (const gt of pairs) {
    const hit = candidates.some(
      (c) => similarity(c.term, gt.term) >= 0.8 && similarity(c.translation, gt.translation) >= 0.75
    );
    if (hit) matched += 1;
  }
  return { matched, total: pairs.length };
}

/** Precision: candidates that correspond to a real vocab row (term side recognizable). */
function scorePrecision(pairs: Pair[], candidates: Array<{ term: string; translation: string }>) {
  let real = 0;
  for (const c of candidates) {
    const hit = pairs.some((gt) => similarity(c.term, gt.term) >= 0.6);
    if (hit) real += 1;
  }
  return { real, total: candidates.length };
}

async function main() {
  const args = parseArgs();
  const mode = (args.mode as string) || 'baseline';
  const langs = (args.langs as string) || (mode === 'baseline' ? 'eng+rus' : 'eng+rus+kaz');
  const psm = (args.psm as string) || (mode === 'baseline' ? '' : '6');
  const usePre = Boolean(args.pre);
  const suffix = (args.suffix as string) || '';

  const groundTruth: Entry[] = JSON.parse(
    readFileSync(join(BENCH_DIR, 'ground_truth.json'), 'utf8')
  );
  // Evaluate the same 12 scenes in every mode (4 clean + 8 degraded);
  // --pre swaps each degraded scene's image for its preprocessed variant.
  const entries = groundTruth.filter((e) => e.variant === 'clean' || e.variant === 'bad');
  const imageFor = (entry: Entry): string => {
    if (usePre && entry.variant === 'bad') return `${entry.name}-pre.jpg`;
    return `${entry.name}.jpg`;
  };

  const worker = await createWorker(langs, 1, {
    cachePath: join(BENCH_DIR, '.cache'),
  });
  if (psm) {
    await worker.setParameters({
      tessedit_pageseg_mode: psm as PSM,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });
  }

  const totals = {
    recall: { matched: 0, total: 0 },
    precision: { real: 0, total: 0 },
    skippedMissing: 0,
    garbageToReview: 0,
  };

  console.log(`mode=${mode}${suffix} langs=${langs} psm=${psm || 'auto'} images=${entries.length}`);
  console.log('image                     | pairs | recall | precision | skipped(missing)');
  console.log('--------------------------+-------+--------+-----------+-----------------');

  for (const entry of entries) {
    const imageUri = join(IMAGES_DIR, imageFor(entry));

    let ocrLines: OcrLine[] = [];
    let rawText = '';
    if (mode === 'baseline') {
      const result = await worker.recognize(imageUri);
      rawText = result.data.text || '';
      ocrLines = rawText
        .split(/\r?\n/)
        .filter(Boolean)
        .map((text) => ({ text, confidence: 100 }));
    } else {
      const result = await worker.recognize(imageUri, {}, { text: true, blocks: true });
      rawText = result.data.text || '';
      const blocks = (result.data as { blocks?: unknown[] }).blocks ?? [];
      for (const block of blocks as Array<{ paragraphs?: Array<{ lines?: OcrLine[] }> }>) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            if (line.text && line.text.trim()) ocrLines.push(line);
          }
        }
      }
    }

    // Baseline calls the parser exactly like the app does today. Improved mode
    // passes per-line OCR confidences; ParseLinesExtra is added to the parser
    // together with the confidence-gating changes.
    const parseWithLines = buildReportFromText as (
      text: string,
      existing: never[],
      source: 'ocr' | 'text',
      extra?: ParseLinesExtra
    ) => ReturnType<typeof buildReportFromText>;
    const report =
      mode === 'baseline'
        ? buildReportFromText(rawText, [], 'ocr')
        : parseWithLines(rawText, [], 'ocr', { lines: ocrLines });

    const candidates = report.candidates.map((c) => ({ term: c.term, translation: c.translation }));
    const recall = scorePairs(entry.pairs, candidates);
    const precision = scorePrecision(entry.pairs, candidates);
    const skippedMissing = report.skipped.filter((s) => s.reason === 'missing_translation').length;

    totals.recall.matched += recall.matched;
    totals.recall.total += recall.total;
    totals.precision.real += precision.real;
    totals.precision.total += precision.total;
    totals.skippedMissing += skippedMissing;

    console.log(
      `${entry.name.padEnd(25)} | ${String(entry.pairs.length).padStart(5)} | ` +
        `${recall.matched}/${recall.total}`.padEnd(6) +
        ` | ${precision.real}/${precision.total}`.padEnd(9) +
        ` | ${skippedMissing}`
    );
  }

  await worker.terminate();

  const recallPct = totals.recall.total
    ? Math.round((totals.recall.matched / totals.recall.total) * 100)
    : 0;
  const precisionPct = totals.precision.total
    ? Math.round((totals.precision.real / totals.precision.total) * 100)
    : 0;
  console.log('------------------------------------------------------------------');
  console.log(
    `TOTAL recall ${totals.recall.matched}/${totals.recall.total} (${recallPct}%) · ` +
      `precision ${totals.precision.real}/${totals.precision.total} (${precisionPct}%) · ` +
      `lines needing manual pairing: ${totals.skippedMissing}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
