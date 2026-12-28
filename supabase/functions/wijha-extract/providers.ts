// AI provider chain: free first, paid last.
//   files with pictures (PDF, photos): Gemini (free tier) -> Claude; a PDF with a text layer can also go to DeepSeek as text
//   text only (Word, Excel, pasted text, voice transcript, web page): Gemini -> DeepSeek (cheap) -> Claude
// A provider is skipped when its key is missing. Any error (quota, no credit, timeout, broken output) moves on to the next.
// Override the order with the AI_ORDER secret, e.g. "claude" or "gemini,claude".
import { SYSTEM, TOOL } from "./schema.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
export type Result = { input: any; usage?: any; stop?: string; provider: string; model: string };
export type Attempt = { provider: string; model: string; error: string };
type Block = { type: string; text?: string; source?: { media_type: string; data: string } };

const hasPictures = (c: Block[]) => c.some((b) => b.type === "document" || b.type === "image");
const errMsg = (status: number, b: any, raw = "") =>
  `${status}: ${b?.error?.message ?? b?.message ?? raw}`.replace(/\s+/g, " ").slice(0, 300);

/* ---------- Claude ---------- */
async function claude(content: Block[], signal: AbortSignal): Promise<Result> {
  const model = env("CLAUDE_MODEL", "claude-sonnet-5-5");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal,
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 16000, system: SYSTEM, tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name }, messages: [{ role: "user", content }] }) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(errMsg(r.status, b));
  const use = (b.content ?? []).find((c: any) => c.type === "tool_use");
  if (!use) throw new Error("no structured result");
  return { input: use.input, usage: b.usage, stop: b.stop_reason, provider: "claude", model };
}

/* ---------- Gemini ---------- */
// Gemini's structured output takes an OpenAPI-style schema: ["string","null"] becomes {type:"string", nullable:true},
// and additionalProperties is not allowed.
export function toGeminiSchema(s: any): any {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "additionalProperties") continue;
    if (k === "type" && Array.isArray(v)) { const t = (v as string[]).filter((x) => x !== "null"); out.type = t[0] ?? "string"; if (t.length < (v as string[]).length) out.nullable = true; continue; }
    out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as any).map(([p, ps]) => [p, toGeminiSchema(ps)])) : toGeminiSchema(v);
  }
  return out;
}
const GEMINI_SCHEMA = toGeminiSchema(TOOL.input_schema);
// each model has its own free daily allowance, so running out on one moves to the next
const geminiModels = () => env("GEMINI_MODELS", "gemini-flash-latest,gemini-3.8-flash,gemini-flash-lite-latest")
  .split(",").map((m) => m.trim()).filter(Boolean);

async function gemini(content: Block[], signal: AbortSignal, attempts: Attempt[]): Promise<Result> {
  const parts = content.map((b) => b.source ? { inline_data: { mime_type: b.source.media_type, data: b.source.data } } : { text: b.text ?? "" });
  // strict = Gemini enforces the schema; if Google rejects the schema as too complex, retry with the schema written in the instructions.
  // think = small "thinking" budget: extraction needs reading, not long reasoning, and thinking made big brochures time out.
  const bodyFor = (strict: boolean, think: boolean) => JSON.stringify({
    system_instruction: { parts: [{ text: strict ? SYSTEM : SYSTEM + "\n\nAnswer with ONE JSON object matching this schema exactly:\n" + JSON.stringify(TOOL.input_schema) }] },
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", ...(strict ? { responseSchema: GEMINI_SCHEMA } : {}), maxOutputTokens: 32000, temperature: 0.1,
      ...(think ? { thinkingConfig: { thinkingBudget: Number(env("GEMINI_THINKING", "1024")) } } : {}) },
  });
  let strict = true, think = env("GEMINI_THINKING", "1024") !== "off"; const busy = new Set<string>();
  const models = geminiModels();
  for (let i = 0; i < models.length; i++) {
    const model = models[i], body = bodyFor(strict, think);
    // one slow model must not eat the whole time budget: each gets a slice, then the next model (or provider) tries
    const perModel = Number(env("GEMINI_MODEL_MS", "65000"));
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(perModel)]), headers: { "x-goog-api-key": env("GEMINI_API_KEY"), "content-type": "application/json" }, body });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(errMsg(r.status, b));
      const cand = b.candidates?.[0];
      const text = (cand?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
      if (!text) throw new Error(`empty answer (${cand?.finishReason ?? b.promptFeedback?.blockReason ?? "?"})`);
      let input: any; try { input = JSON.parse(text); } catch { throw new Error(`broken JSON (${cand?.finishReason ?? "?"})`); }
      return { input, usage: b.usageMetadata, stop: cand?.finishReason, provider: "gemini", model };
    } catch (e) {
      if (signal.aborted) throw e;
      let msg = String((e as Error).message ?? e);
      if (/Timeout|Abort/i.test(String((e as Error).name))) msg = `504: model too slow (over ${perModel / 1000} s)`;
      // this model does not accept the thinking setting: same model again without it
      if (think && /^400/.test(msg) && /think/i.test(msg)) { think = false; attempts.push({ provider: "gemini", model, error: msg }); i--; continue; }
      if (strict && /^400/.test(msg) && /schema|nesting|too many states|constraint|invalid argument/i.test(msg)) { strict = false; attempts.push({ provider: "gemini", model, error: msg }); i--; continue; }
      // wrong model name or used up its free allowance: try the next Gemini model; anything else: give up on Gemini
      if (/^503/.test(msg) && !busy.has(model)) { busy.add(model); await new Promise((r) => setTimeout(r, 3000)); i--; continue; }   // busy: one more try on the same model
      if (i < models.length - 1 && /^(400|404|429|500|503|504)/.test(msg)) { attempts.push({ provider: "gemini", model, error: msg }); continue; }
      throw Object.assign(new Error(msg), { model });
    }
  }
  throw new Error("no Gemini model left");
}

/* ---------- DeepSeek (text only, OpenAI-style JSON mode) ---------- */
async function deepseek(content: Block[], signal: AbortSignal): Promise<Result> {
  const model = env("DEEPSEEK_MODEL", "deepseek-chat");
  let text = content.map((b) => b.text ?? "").join("\n\n");
  const alt = (content as any).alt;
  if (hasPictures(content)) {   // a PDF: DeepSeek cannot see pictures, so it reads the words inside the PDF
    const pdfText = alt ? await alt() : "";
    if (pdfText.length < 300) throw new Error("PDF has no readable text (scanned pictures only)");
    text = "PDF text:\n" + pdfText + "\n\n" + text;
  }
  const r = await fetch("https://api.deepseek.com/chat/completions", { method: "POST", signal,
    headers: { authorization: `Bearer ${env("DEEPSEEK_API_KEY")}`, "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 8000, temperature: 0.1, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM + "\n\nAnswer with ONE json object that matches this JSON schema exactly (no prose):\n" + JSON.stringify(TOOL.input_schema) },
        { role: "user", content: text },
      ] }) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(errMsg(r.status, b));
  const out = b.choices?.[0]?.message?.content;
  if (!out) throw new Error("empty answer");
  let input: any; try { input = JSON.parse(out); } catch { throw new Error(`broken JSON (${b.choices?.[0]?.finish_reason ?? "?"})`); }
  return { input, usage: b.usage, stop: b.choices?.[0]?.finish_reason, provider: "deepseek", model };
}

/* ---------- chain ---------- */
const KEY: Record<string, string> = { gemini: "GEMINI_API_KEY", deepseek: "DEEPSEEK_API_KEY", claude: "ANTHROPIC_API_KEY" };

export function plan(content: Block[]): string[] {
  const order = env("AI_ORDER", "gemini,deepseek,claude").split(",").map((s) => s.trim()).filter((p) => KEY[p]);
  const alt = !!(content as any).alt;
  const ok = order.filter((p) => env(KEY[p]) && !(p === "deepseek" && hasPictures(content) && !alt));
  // a big picture-heavy PDF is slow for Gemini: let DeepSeek read its text first
  const big = content.some((b) => (b.source?.data.length ?? 0) > 8_000_000);
  return big && alt && ok.includes("deepseek") ? ["deepseek", ...ok.filter((p) => p !== "deepseek")] : ok;
}

const usable = (x: any) => x && typeof x === "object" && (x.not_an_offer === true || (Array.isArray(x.offers) && x.offers.length > 0));

// The free plan stops a function after ~150 s, so every attempt gets only what is left of that budget.
export async function readWithAI(content: Block[], budgetMs = 140_000): Promise<Result & { attempts: Attempt[] }> {
  const attempts: Attempt[] = [], t0 = Date.now(), order = plan(content);
  if (!order.length) throw new Error("لا يوجد مفتاح ذكاء اصطناعي مُفعّل (GEMINI_API_KEY / DEEPSEEK_API_KEY / ANTHROPIC_API_KEY)");
  for (const p of order) {
    const left = budgetMs - (Date.now() - t0);
    if (left < 15_000) { attempts.push({ provider: p, model: "-", error: "no time left" }); continue; }
    // a provider that still has a fallback after it may use only part of the time
    const notLast = order.indexOf(p) < order.length - 1;
    const cap = p === "gemini" && notLast ? Math.min(left - 5_000, Number(env("GEMINI_TOTAL_MS", "110000")))
      : p === "deepseek" && notLast ? Math.min(left - 5_000, Number(env("DEEPSEEK_TOTAL_MS", "70000"))) : left - 5_000;
    const signal = AbortSignal.timeout(cap);
    try {
      const r = p === "gemini" ? await gemini(content, signal, attempts) : p === "deepseek" ? await deepseek(content, signal) : await claude(content, signal);
      if (!usable(r.input)) throw Object.assign(new Error("answer did not match the offer structure"), { model: r.model });
      return { ...r, attempts };
    } catch (e) {
      const err = e as Error & { model?: string };
      attempts.push({ provider: p, model: err.model ?? "-", error: signal.aborted ? "timed out" : String(err.message ?? e).slice(0, 200) });
    }
  }
  throw Object.assign(new Error("تعذّرت القراءة الآلية: " + attempts.map((a) => `${a.provider} ${a.error}`).join(" | ").slice(0, 260)), { attempts });
}

