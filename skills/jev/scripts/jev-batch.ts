// Batch runner for TypeSafe's Jev API (POST https://api.typesafe.ai/v1/systemone).
//
//   node jev-batch.ts --items items.jsonl --questions questions.json --out results.jsonl
//     [--model jev-latest] [--concurrency 8] [--limit N] [--dry-run]
//     [--images] [--long-context] [--sort QID] [--choice-value OPT] [--min N] [--top N]
//   node jev-batch.ts --summarize --out results.jsonl [--sort QID] [--choice-value OPT] [--min N] [--top N]

import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const ENDPOINT = "https://api.typesafe.ai/v1/systemone";
export const DEFAULT_MODEL = "jev-latest";
export const PRICE_PER_MTOK_USD = 0.042;

const USAGE = [
  "usage:",
  "  jev-batch.ts --items FILE --questions FILE --out FILE [--model ID] [--concurrency N] [--limit N] [--dry-run] [--images] [--long-context] [--sort QID] [--choice-value OPT] [--min N] [--top N]",
  "  jev-batch.ts --summarize --out FILE [--sort QID] [--choice-value OPT] [--min N] [--top N]",
].join("\n");

export type QuestionType = "noul" | "choice" | "score" | "box";

export interface Question {
  type: QuestionType;
  instructions: unknown;
  criteria?: unknown;
}

export interface QuestionsConfig {
  model?: string;
  questions: Record<string, Question>;
}

export type ImageFormat = "png" | "jpg" | "jpeg";

export type InputAsset =
  | { type: "image"; format: ImageFormat; data_base64: string }
  | { type: "image"; path: string; format?: ImageFormat };

export interface WireAsset {
  type: "image";
  format: ImageFormat;
  data_base64: string;
}

export interface BatchItem {
  id: string;
  state: unknown;
  assets?: Record<string, InputAsset>;
  meta?: unknown;
}

export interface NoulAnswer {
  type: "noul";
  noul: number;
}

export interface ChoiceAnswer {
  type: "choice";
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
}

export interface ScoreAnswer {
  type: "score";
  score: number;
  confidence: number;
  legend: Record<string, unknown>;
  probabilities: Record<string, number>;
}

export interface BoxAnswer {
  type: "box";
  box: { top: number; bottom: number; left: number; right: number };
  confidence: number | null;
}

export type Answer = NoulAnswer | ChoiceAnswer | ScoreAnswer | BoxAnswer;

export interface Usage {
  input_tokens: number;
  output_tokens: number;
}

export interface ResultLine {
  id: string;
  model: string;
  answers: Record<string, Answer>;
  usage: Usage;
  meta?: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isValidState = (v: unknown): boolean =>
  typeof v === "string" || Array.isArray(v) || isRecord(v);

const isValidInstruction = (v: unknown): boolean => {
  if (typeof v === "string") return v.trim().length > 0;
  return Array.isArray(v) || isRecord(v);
};

/** Extract a single KEY=VALUE entry from a dotenv-style file without loading unrelated keys. */
export function parseEnvValue(content: string, key: string): string | undefined {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const stripped = line.startsWith("export ") ? line.slice(7).trim() : line;
    const eq = stripped.indexOf("=");
    if (eq <= 0) continue;
    if (stripped.slice(0, eq).trim() !== key) continue;
    let val = stripped.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val) return val;
  }
  return undefined;
}

export function resolveApiKey(
  env: Record<string, string | undefined> = process.env,
  candidateFiles?: readonly string[],
): { key: string; source: string } | null {
  const fromEnv = env.TYPESAFE_API_KEY?.trim();
  if (fromEnv) return { key: fromEnv, source: "environment" };

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const skillDir = resolve(scriptDir, "..");
  const skillsParent = resolve(skillDir, "..");
  const homeSkills = resolve(homedir(), ".agents", "skills");
  const files = candidateFiles ?? [
    resolve(skillDir, ".env.local"),
    resolve(skillsParent, ".local.env"),
    resolve(homeSkills, ".local.env"),
    resolve(skillsParent, "perf-review", ".env.local"),
    resolve(homeSkills, "perf-review", ".env.local"),
  ];

  const seen = new Set<string>();
  for (const file of files) {
    if (seen.has(file)) continue;
    seen.add(file);
    if (!existsSync(file)) continue;
    const value = parseEnvValue(readFileSync(file, "utf8"), "TYPESAFE_API_KEY");
    if (value) return { key: value, source: file };
  }
  return null;
}

export function parseQuestionsConfig(raw: unknown, label: string): QuestionsConfig {
  if (!isRecord(raw)) throw new Error(`${label}: expected a JSON object`);

  let model: string | undefined;
  let questionsObj: unknown = raw;
  if ("questions" in raw && isRecord(raw.questions)) {
    questionsObj = raw.questions;
    if (raw.model !== undefined) {
      if (typeof raw.model !== "string" || !raw.model.trim()) {
        throw new Error(`${label}: model must be a non-empty string`);
      }
      model = raw.model.trim();
    }
  }

  if (!isRecord(questionsObj) || Object.keys(questionsObj).length === 0) {
    throw new Error(`${label}: expected at least one question`);
  }

  const questions: Record<string, Question> = {};
  for (const [id, q] of Object.entries(questionsObj)) {
    if (!isRecord(q)) throw new Error(`${label}.${id}: expected an object`);
    const type = q.type;
    if (type !== "noul" && type !== "choice" && type !== "score" && type !== "box") {
      throw new Error(`${label}.${id}: type must be noul, choice, score, or box`);
    }
    if (!isValidInstruction(q.instructions)) {
      throw new Error(`${label}.${id}: instructions must be a non-empty string, object, or array`);
    }
    if (type === "score") {
      if (!Array.isArray(q.criteria) || q.criteria.length < 2 || q.criteria.length > 10) {
        throw new Error(`${label}.${id}: score criteria must be an array of 2 to 10 levels`);
      }
    } else if (type === "choice") {
      if (!isRecord(q.criteria) || Object.keys(q.criteria).length < 1 || Object.keys(q.criteria).length > 255) {
        throw new Error(`${label}.${id}: choice criteria must be an object with 1 to 255 options`);
      }
    } else if (type === "noul" && q.criteria !== undefined) {
      if (!isRecord(q.criteria) || !("true" in q.criteria) || !("false" in q.criteria)) {
        throw new Error(`${label}.${id}: noul criteria must be an object with "true" and "false" keys`);
      }
    } else if (type === "box" && q.criteria !== undefined) {
      throw new Error(`${label}.${id}: box questions do not take criteria`);
    }
    questions[id] = q.criteria === undefined
      ? { type, instructions: q.instructions }
      : { type, instructions: q.instructions, criteria: q.criteria };
  }

  return model === undefined ? { questions } : { model, questions };
}

function inferImageFormat(filePath: string): ImageFormat {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".png") return "png";
  if (ext === ".jpg") return "jpg";
  if (ext === ".jpeg") return "jpeg";
  throw new Error(`Unsupported image extension "${ext}" for ${filePath}; use png, jpg, or jpeg`);
}

function validateInputAsset(raw: unknown, label: string): InputAsset {
  if (!isRecord(raw) || raw.type !== "image") {
    throw new Error(`${label}: asset must have type "image"`);
  }
  if (typeof raw.path === "string" && raw.path.trim()) {
    const format = raw.format === undefined ? undefined : validateFormat(raw.format, label);
    return format === undefined ? { type: "image", path: raw.path } : { type: "image", path: raw.path, format };
  }
  if (typeof raw.data_base64 === "string" && raw.data_base64.length > 0) {
    const format = validateFormat(raw.format, label);
    return { type: "image", format, data_base64: raw.data_base64 };
  }
  throw new Error(`${label}: image asset needs either "path" or "format" + "data_base64"`);
}

function validateFormat(raw: unknown, label: string): ImageFormat {
  if (raw === "png" || raw === "jpg" || raw === "jpeg") return raw;
  throw new Error(`${label}: format must be png, jpg, or jpeg`);
}

export function parseItemsJsonl(text: string, label: string): BatchItem[] {
  const items: BatchItem[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch (e) {
      throw new Error(`${label}:${i + 1}: invalid JSON (${String(e)})`);
    }
    if (!isRecord(raw)) throw new Error(`${label}:${i + 1}: expected a JSON object`);

    const rawId = raw.id;
    const id = typeof rawId === "string" ? rawId.trim() : typeof rawId === "number" && Number.isFinite(rawId) ? String(rawId) : "";
    if (!id) throw new Error(`${label}:${i + 1}: missing non-empty "id"`);
    if (seen.has(id)) throw new Error(`${label}:${i + 1}: duplicate id "${id}"`);
    seen.add(id);

    if (!isValidState(raw.state)) {
      throw new Error(`${label}:${i + 1}: "state" must be a string, object, or array`);
    }

    let assets: Record<string, InputAsset> | undefined;
    if (raw.assets !== undefined) {
      if (!isRecord(raw.assets) || Object.keys(raw.assets).length === 0) {
        throw new Error(`${label}:${i + 1}: "assets" must be a non-empty object`);
      }
      assets = {};
      for (const [k, v] of Object.entries(raw.assets)) {
        assets[k] = validateInputAsset(v, `${label}:${i + 1}.assets.${k}`);
      }
    }

    const item: BatchItem = { id, state: raw.state };
    if (assets !== undefined) item.assets = assets;
    if (raw.meta !== undefined) item.meta = raw.meta;
    items.push(item);
  }
  return items;
}

export function materializeAssets(
  assets: Record<string, InputAsset>,
  baseDir: string,
): Record<string, WireAsset> {
  const out: Record<string, WireAsset> = {};
  for (const [key, asset] of Object.entries(assets)) {
    if ("data_base64" in asset) {
      out[key] = asset;
    } else {
      const abs = isAbsolute(asset.path) ? asset.path : resolve(baseDir, asset.path);
      const format = asset.format ?? inferImageFormat(abs);
      const data_base64 = readFileSync(abs).toString("base64");
      out[key] = { type: "image", format, data_base64 };
    }
  }
  return out;
}

export function readResults(path: string): ResultLine[] {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, "utf8");
  const byId = new Map<string, ResultLine>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (e) {
      throw new Error(`${path}:${i + 1}: invalid JSON (${String(e)})`);
    }
    if (!isRecord(parsed) || typeof parsed.id !== "string" || !isRecord(parsed.answers)) {
      throw new Error(`${path}:${i + 1}: unexpected result record`);
    }
    byId.set(parsed.id, parsed as unknown as ResultLine);
  }
  return [...byId.values()];
}

export function estimateBatchTokens(items: readonly BatchItem[], questions: Record<string, Question>): {
  estimatedInputTokens: number;
  estimatedCostUsd: number;
  imageCount: number;
} {
  const questionsChars = JSON.stringify(questions).length;
  let totalChars = 0;
  let imageCount = 0;
  for (const item of items) {
    totalChars += JSON.stringify(item.state).length + questionsChars;
    if (item.assets) imageCount += Object.keys(item.assets).length;
  }
  // Rough 4 chars/token heuristic for text plus ~300 tokens per image.
  const estimatedInputTokens = Math.ceil(totalChars / 4) + imageCount * 300;
  const estimatedCostUsd = (estimatedInputTokens / 1_000_000) * PRICE_PER_MTOK_USD;
  return { estimatedInputTokens, estimatedCostUsd, imageCount };
}

export function answerRankValue(answer: Answer | undefined, choiceValue?: string): number | null {
  if (!answer) return null;
  if (answer.type === "noul") return answer.noul;
  if (answer.type === "score") return answer.score;
  if (answer.type === "choice") {
    const key = choiceValue ?? answer.choice;
    return answer.probabilities[key] ?? 0;
  }
  if (answer.type === "box") return answer.confidence ?? 0;
  return null;
}

export function formatSummary(
  results: readonly ResultLine[],
  opts: { sort?: string | undefined; choiceValue?: string | undefined; min?: number | undefined; top?: number | undefined } = {},
): string {
  const lines: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  const questionIds = new Set<string>();
  for (const r of results) {
    inputTokens += r.usage?.input_tokens ?? 0;
    outputTokens += r.usage?.output_tokens ?? 0;
    for (const qid of Object.keys(r.answers)) questionIds.add(qid);
  }
  const cost = (inputTokens / 1_000_000) * PRICE_PER_MTOK_USD;
  lines.push(`Results: ${results.length} items | input tokens: ${inputTokens.toLocaleString()} | output tokens: ${outputTokens.toLocaleString()} | est. cost: $${cost.toFixed(4)}`);

  for (const qid of questionIds) {
    const answers = results.map((r) => r.answers[qid]).filter((a): a is Answer => a !== undefined);
    const first = answers[0];
    if (!first) continue;
    if (first.type === "noul") {
      const vals = (answers as NoulAnswer[]).map((a) => a.noul);
      const yes = vals.filter((v) => v >= 0.7).length;
      const mid = vals.filter((v) => v > 0.3 && v < 0.7).length;
      const no = vals.filter((v) => v <= 0.3).length;
      lines.push(`  ${qid} (noul): >=0.7: ${yes}, 0.3..0.7: ${mid}, <=0.3: ${no}`);
    } else if (first.type === "score") {
      const vals = (answers as ScoreAnswer[]).map((a) => a.score).sort((a, b) => a - b);
      const min = vals[0] ?? 0;
      const med = vals[Math.floor(vals.length / 2)] ?? 0;
      const max = vals[vals.length - 1] ?? 0;
      lines.push(`  ${qid} (score): min=${min.toFixed(2)} median=${med.toFixed(2)} max=${max.toFixed(2)}`);
    } else if (first.type === "choice") {
      const counts = new Map<string, number>();
      for (const a of answers as ChoiceAnswer[]) counts.set(a.choice, (counts.get(a.choice) ?? 0) + 1);
      const topChoices = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(", ");
      lines.push(`  ${qid} (choice): ${topChoices}`);
    } else if (first.type === "box") {
      lines.push(`  ${qid} (box): ${answers.length} boxes`);
    }
  }

  const sortQid = opts.sort ?? (opts.top !== undefined && questionIds.size === 1 ? [...questionIds][0] : undefined);
  if (sortQid) {
    const limit = opts.top ?? 10;
    const ranked = results
      .map((r) => ({ r, val: answerRankValue(r.answers[sortQid], opts.choiceValue) }))
      .filter((x): x is { r: ResultLine; val: number } => x.val !== null && (opts.min === undefined || x.val >= opts.min))
      .sort((a, b) => b.val - a.val);

    const heading = opts.choiceValue ? `${sortQid}=${opts.choiceValue}` : sortQid;
    lines.push(`\nTop ${Math.min(limit, ranked.length)} of ${ranked.length} matching items by ${heading}:`);
    for (const { r, val } of ranked.slice(0, limit)) {
      const ans = r.answers[sortQid];
      const extra = ans?.type === "choice" ? ` choice=${ans.choice}` : "";
      const metaPreview = r.meta === undefined ? "" : ` ${JSON.stringify(r.meta).slice(0, 140)}`;
      lines.push(`  ${val.toFixed(3)}${extra}\t${r.id}${metaPreview}`);
    }
  }

  return lines.join("\n");
}

function retryAfterSeconds(res: Response, attempt: number): number | null {
  const header = Number(res.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return header;
  if (res.status === 429 || res.status === 529 || res.status >= 500) {
    return Math.min(60, 2 ** attempt);
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (msg: string) => process.stderr.write(`${msg}\n`);

function fatal(msg: string): never {
  log(msg);
  process.exit(1);
}

async function callJev(
  key: string,
  body: Record<string, unknown>,
  flags: { images: boolean; longContext: boolean },
  attempts = 6,
): Promise<{ model: string; answers: Record<string, Answer>; usage: Usage }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (flags.images) headers["TypeSafe-Danger-Zone-Images"] = "true";
  if (flags.longContext) headers["TypeSafe-Danger-Zone-Long-Context"] = "true";

  const payload = JSON.stringify(body);
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, { method: "POST", headers, body: payload, signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      if (attempt >= attempts) throw new Error(`POST ${ENDPOINT} failed: ${String(e)}`, { cause: e });
      const wait = Math.min(60, 2 ** attempt);
      log(`  network error, retrying in ${wait}s: ${String(e).slice(0, 140)}`);
      await sleep(wait * 1000);
      continue;
    }

    if (res.ok) {
      const json = (await res.json()) as unknown;
      if (!isRecord(json) || typeof json.model !== "string" || !isRecord(json.answers) || !isRecord(json.usage)) {
        throw new Error("Unexpected Jev response shape");
      }
      return {
        model: json.model,
        answers: json.answers as Record<string, Answer>,
        usage: {
          input_tokens: Number(json.usage.input_tokens ?? 0),
          output_tokens: Number(json.usage.output_tokens ?? 0),
        },
      };
    }

    const wait = retryAfterSeconds(res, attempt);
    const errText = (await res.text()).slice(0, 300);
    if (wait === null || attempt >= attempts) {
      throw new Error(`HTTP ${res.status}: ${errText}`);
    }
    log(`  HTTP ${res.status}, retrying in ${wait}s`);
    await sleep(wait * 1000);
  }
}

function isMain(url: string): boolean {
  const script = process.argv[1];
  if (script === undefined) return false;
  try {
    return realpathSync(script) === realpathSync(fileURLToPath(url));
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      items: { type: "string" },
      questions: { type: "string" },
      out: { type: "string" },
      model: { type: "string" },
      concurrency: { type: "string", default: "8" },
      limit: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      summarize: { type: "boolean", default: false },
      images: { type: "boolean", default: false },
      "long-context": { type: "boolean", default: false },
      sort: { type: "string" },
      "choice-value": { type: "string" },
      min: { type: "string" },
      top: { type: "string" },
    },
    allowPositionals: false,
  });

  const min = values.min === undefined ? undefined : Number(values.min);
  const top = values.top === undefined ? undefined : Number(values.top);
  if (min !== undefined && !Number.isFinite(min)) fatal(`--min must be a number.\n${USAGE}`);
  if (top !== undefined && (!Number.isInteger(top) || top < 1)) fatal(`--top must be a positive integer.\n${USAGE}`);

  if (values.summarize) {
    if (!values.out) fatal(`--summarize requires --out.\n${USAGE}`);
    const results = readResults(values.out);
    process.stdout.write(`${formatSummary(results, { sort: values.sort, choiceValue: values["choice-value"], min, top })}\n`);
    return;
  }

  if (!values.items || !values.questions || !values.out) fatal(USAGE);
  const concurrency = Number(values.concurrency);
  const limit = values.limit === undefined ? Infinity : Number(values.limit);
  if (!Number.isInteger(concurrency) || concurrency < 1) fatal(`--concurrency must be a positive integer.\n${USAGE}`);
  if (values.limit !== undefined && (!Number.isInteger(limit) || limit < 1)) fatal(`--limit must be a positive integer.\n${USAGE}`);

  const qConfig = parseQuestionsConfig(JSON.parse(readFileSync(values.questions, "utf8")), values.questions);
  const model = values.model ?? qConfig.model ?? DEFAULT_MODEL;
  const items = parseItemsJsonl(readFileSync(values.items, "utf8"), values.items);
  const itemsDir = dirname(resolve(values.items));

  const existing = readResults(values.out);
  const doneIds = new Set(existing.map((r) => r.id));
  const remaining = items.filter((item) => !doneIds.has(item.id));
  const todo = remaining.slice(0, limit);

  const hasBox = Object.values(qConfig.questions).some((q) => q.type === "box");
  const keyInfo = resolveApiKey();

  if (values["dry-run"]) {
    for (const item of todo) {
      if (!item.assets) continue;
      for (const [k, asset] of Object.entries(item.assets)) {
        if ("path" in asset) {
          const abs = isAbsolute(asset.path) ? asset.path : resolve(itemsDir, asset.path);
          if (!existsSync(abs)) fatal(`Missing image asset ${k} for item ${item.id}: ${abs}`);
          if (!asset.format) inferImageFormat(abs);
        }
      }
    }
    const est = estimateBatchTokens(todo, qConfig.questions);
    const qList = Object.entries(qConfig.questions).map(([id, q]) => `${id} (${q.type})`).join(", ");
    process.stdout.write([
      `Dry run OK (no API calls made)`,
      `  model: ${model}`,
      `  items: ${items.length} total, ${doneIds.size} already in ${values.out}, ${todo.length} to send`,
      `  questions (${Object.keys(qConfig.questions).length}): ${qList}`,
      `  images: ${est.imageCount}${hasBox || est.imageCount > 0 || values.images ? " (TypeSafe-Danger-Zone-Images: true)" : ""}`,
      `  est. input tokens: ~${est.estimatedInputTokens.toLocaleString()} (~$${est.estimatedCostUsd.toFixed(4)} at $${PRICE_PER_MTOK_USD}/Mtok; output free)`,
      `  api key: ${keyInfo ? `found (${keyInfo.source})` : "MISSING (set TYPESAFE_API_KEY in env, skills/jev/.env.local, or ~/.agents/skills/.local.env)"}`,
    ].join("\n") + "\n");
    return;
  }

  if (!keyInfo) {
    fatal("TYPESAFE_API_KEY missing. Set it in your shell, skills/jev/.env.local, or ~/.agents/skills/.local.env (create one at https://console.typesafe.ai/keys).");
  }

  mkdirSync(dirname(resolve(values.out)), { recursive: true });
  log(`${items.length} items, ${doneIds.size} already done, ${todo.length} to send (model=${model}, concurrency=${concurrency})`);

  let next = 0;
  let finished = 0;
  let failed = 0;
  let stopError = "";
  const questionKeys = Object.keys(qConfig.questions);

  const worker = async () => {
    for (let i = next++; i < todo.length && !stopError; i = next++) {
      const item = todo[i];
      if (!item) continue;
      try {
        const wireAssets = item.assets ? materializeAssets(item.assets, itemsDir) : undefined;
        const body: Record<string, unknown> = {
          model,
          state: item.state,
          questions: qConfig.questions,
        };
        if (wireAssets) body.assets = wireAssets;

        const useImages = Boolean(values.images || hasBox || wireAssets);
        const res = await callJev(keyInfo.key, body, { images: useImages, longContext: Boolean(values["long-context"]) });
        const missing = questionKeys.filter((k) => !(k in res.answers));
        if (missing.length) throw new Error(`Jev returned no answer for: ${missing.join(", ")}`);

        const record: ResultLine = {
          id: item.id,
          model: res.model,
          answers: res.answers,
          usage: res.usage,
          ...(item.meta !== undefined ? { meta: item.meta } : {}),
        };
        appendFileSync(values.out!, `${JSON.stringify(record)}\n`);
      } catch (e) {
        failed++;
        const msg = String(e);
        if (/HTTP 40[123]:/.test(msg)) {
          stopError = msg.slice(0, 300);
        } else {
          log(`  failed ${item.id}: ${msg.slice(0, 220)}`);
        }
      }
      if (++finished % 50 === 0 || finished === todo.length) {
        log(`  ${finished}/${todo.length}`);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, todo.length)) }, worker));
  if (stopError) fatal(`stopped: ${stopError}`);
  log(`wrote ${values.out}: ${finished - failed} succeeded, ${failed} failed (rerun to retry)`);

  const allResults = readResults(values.out);
  process.stdout.write(`${formatSummary(allResults, { sort: values.sort, choiceValue: values["choice-value"], min, top })}\n`);
  if (failed > 0) process.exitCode = 1;
}

if (isMain(import.meta.url)) await main();
