// wijha-extract — turns one uploaded item (PDF / Word / image / Excel / text / voice transcript / link)
// into draft Wijha offers in the standard categories, ready for human review.
// Deploy: supabase functions deploy wijha-extract
// Secrets: GEMINI_API_KEY, DEEPSEEK_API_KEY, ANTHROPIC_API_KEY (at least one), optional AI_ORDER, GEMINI_MODELS, CLAUDE_MODEL, DEEPSEEK_MODEL, DAILY_LIMIT,
//          VAULT_API_URL + VAULT_SHARED_SECRET (only for files uploaded through the separate upload page)
import { readWithAI } from "./providers.ts";
import { mapOffer, type Context } from "./map.ts";
import { parseTemplate } from "./template.ts";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const SB_URL = () => env("SUPABASE_URL");
const SERVICE = () => env("SUPABASE_SERVICE_ROLE_KEY");
const ANON = () => env("SUPABASE_ANON_KEY");
const DAILY_LIMIT = () => Number(env("DAILY_LIMIT", "40"));     // per company per day: protects the AI bill
const MAX_BYTES = 20 * 1024 * 1024;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest(path: string, init: RequestInit = {}, key = SERVICE(), bearer = SERVICE()) {
  const r = await fetch(`${SB_URL()}/rest/v1/${path}`, { ...init,
    headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) } });
  const t = await r.text(); const b = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`db ${r.status}: ${(b && (b.message || b.hint)) || t}`.slice(0, 300));
  return b;
}
const patchImport = (id: string, body: Record<string, unknown>) =>
  rest(`wijha_imports?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ ...body, updated_at: new Date().toISOString() }) });

// fast base64: the free plan allows ~2s CPU per call, and the old string-building version took ~0.7s+ on a 12 MB brochure
const B64 = new TextEncoder().encode("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/");
function b64(bytes: Uint8Array): string {
  const nat = (bytes as any).toBase64; if (typeof nat === "function") return nat.call(bytes);
  const n = bytes.length, out = new Uint8Array(Math.ceil(n / 3) * 4); let o = 0, i = 0;
  for (; i + 2 < n; i += 3) { const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out[o++] = B64[v >> 18]; out[o++] = B64[(v >> 12) & 63]; out[o++] = B64[(v >> 6) & 63]; out[o++] = B64[v & 63]; }
  if (i < n) { const v = (bytes[i] << 16) | ((i + 1 < n ? bytes[i + 1] : 0) << 8);
    out[o++] = B64[v >> 18]; out[o++] = B64[(v >> 12) & 63]; out[o++] = i + 1 < n ? B64[(v >> 6) & 63] : 61; out[o++] = 61; }
  return new TextDecoder().decode(out);
}
const ext = (p: string) => (p.split(".").pop() || "").toLowerCase();
const IMG: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const AUDIO = ["webm", "m4a", "mp3", "ogg", "wav", "aac", "opus", "mp4"];

// bytes of a file the company uploaded through the separate upload page (the vault). Every read is logged by the vault.
async function vaultBytes(fileId: string, ownerRef: string): Promise<{ bytes: Uint8Array; ext: string }> {
  const url = env("VAULT_API_URL"), secret = env("VAULT_SHARED_SECRET");
  if (!url || secret.length < 32) throw new Error("الخزنة غير مفعّلة بعد");
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-vault-secret": secret },
    body: JSON.stringify({ action: "get_file", file_id: fileId, owner_ref: ownerRef, actor: "wijha-extract", reason: "offer reading" }), signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`vault file not found (${r.status})`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), ext: (r.headers.get("X-File-Ext") || "").toLowerCase() };
}

async function fileBlocks(path: string, vault?: { id: string; owner: string }): Promise<any[]> {
  let bytes: Uint8Array, e: string;
  if (vault) { const v = await vaultBytes(vault.id, vault.owner); bytes = v.bytes; e = v.ext; }
  else {
    const r = await fetch(`${SB_URL()}/storage/v1/object/offer-intake/${path.split("/").map(encodeURIComponent).join("/")}`,
      { headers: { apikey: SERVICE(), Authorization: `Bearer ${SERVICE()}` } });
    if (!r.ok) throw new Error(`file not found (${r.status})`);
    bytes = new Uint8Array(await r.arrayBuffer()); e = ext(path);
  }
  if (bytes.length > MAX_BYTES) throw new Error("الملف أكبر من 20 ميجا");
  if (e === "pdf") {
    const out: any[] = [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(bytes) } }];
    // the words inside the PDF, read only if a text-only AI (DeepSeek) has to step in
    (out as any).alt = async () => {
      const { extractText, getDocumentProxy } = await import("npm:unpdf@0.12.1");
      const pdf = await getDocumentProxy(bytes.slice());
      const { text } = await extractText(pdf, { mergePages: true });
      return String(text).replace(/\s+/g, " ").trim().slice(0, 60_000);
    };
    return out;
  }
  if (IMG[e]) return [{ type: "image", source: { type: "base64", media_type: IMG[e], data: b64(bytes) } }];
  if (e === "docx") {
    const mammoth = await import("npm:mammoth@1.8.0");
    const { Buffer } = await import("node:buffer");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) as any });
    return [{ type: "text", text: "Word document content:\n" + value.slice(0, 120_000) }];
  }
  if (e === "xlsx" || e === "xls") {
    const XLSX = await import("npm:xlsx@0.18.5");
    const wb = XLSX.read(bytes, { type: "array" });
    const tpl = parseTemplate(XLSX, wb);                       // the Wijha Excel template is read exactly, without AI
    if (tpl) { const out: any[] = []; (out as any).template = tpl; return out; }
    const csv = wb.SheetNames.map((n: string) => `# sheet ${n}\n` + XLSX.utils.sheet_to_csv(wb.Sheets[n])).join("\n\n");
    return [{ type: "text", text: "Spreadsheet content (CSV):\n" + csv.slice(0, 120_000) }];
  }
  if (e === "txt" || e === "csv") return [{ type: "text", text: new TextDecoder().decode(bytes).slice(0, 120_000) }];
  if (AUDIO.includes(e)) return [];   // voice: the browser sends the transcript in raw_text; the audio is kept for humans
  if (e === "doc" || e === "heic") throw new Error(e === "doc" ? "ملف Word قديم (.doc) — احفظه كـ .docx أو PDF" : "صورة HEIC — أرسلها كـ JPG");
  throw new Error(`نوع ملف غير مدعوم: .${e}`);
}

async function pageText(url: string) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(u.hostname) || u.hostname.endsWith(".internal"))
    throw new Error("رابط غير مسموح");
  const r = await fetch(u, { redirect: "follow", headers: { "User-Agent": "WijhaBot/1.0 (+offer import requested by the company)" } });
  const html = (await r.text()).slice(0, 600_000);
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").slice(0, 60_000);
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "sign in first" }, 401);
  let importId = "";
  try { importId = String((await req.json()).import_id ?? ""); } catch { /* */ }
  if (!/^[0-9a-f-]{36}$/i.test(importId)) return json({ error: "import_id required" }, 400);

  // 1) the CALLER must be allowed to see this import (database rules decide, using their own token)
  const mine = await rest(`wijha_imports?id=eq.${importId}&select=*`, {}, ANON(), jwt).catch(() => []);
  const imp = mine?.[0];
  if (!imp) return json({ error: "not found or not allowed" }, 403);
  // a run killed by the platform time limit leaves "processing" behind: allow a retry after 3 minutes
  if (imp.status === "processing" && Date.now() - Date.parse(imp.updated_at ?? 0) < 180_000) return json({ error: "already processing" }, 409);
  if (imp.result_offer_id) return json({ error: "already turned into an offer", offer_id: imp.result_offer_id }, 409);

  // 2) cost guard
  const today = new Date().toISOString().slice(0, 10);
  const used = await rest(`wijha_imports?company_id=eq.${imp.company_id}&status=in.(extracted,imported,failed)&updated_at=gte.${today}&select=id`);
  if (used.length >= DAILY_LIMIT()) return json({ error: "daily limit reached for this company" }, 429);

  await patchImport(importId, { status: "processing", error: null });
  const made: string[] = [];
  try {
    const content: any[] = [];
    let template: { offers: any[]; rowErrors: string[] } | null = null;
    if (imp.file_path || imp.vault_file_id) { const fb = await fileBlocks(imp.file_path ?? "", imp.vault_file_id ? { id: imp.vault_file_id, owner: imp.company_id } : undefined); template = (fb as any).template ?? null; (content as any).alt = (fb as any).alt ?? null; content.push(...fb); }
    if (imp.url) content.push({ type: "text", text: `Web page text (${imp.url}):\n` + await pageText(imp.url) });
    if (imp.raw_text) content.push({ type: "text", text: (imp.kind === "voice" ? "Voice-note transcript (Egyptian Arabic, may contain recognition errors):\n" : "Pasted text:\n") + String(imp.raw_text).slice(0, 60_000) });
    if (!content.length && !template) throw new Error(imp.kind === "voice" ? "لم يصل نص التسجيل الصوتي — اكتب ما قلته في خانة النص" : "لا يوجد محتوى للقراءة");
    const hint = [imp.title_hint && `Title hint from uploader: ${imp.title_hint}`, imp.note && `Uploader note: ${imp.note}`].filter(Boolean).join("\n");
    content.push({ type: "text", text: (hint ? hint + "\n\n" : "") + "Extract every offer above into Wijha's standard offer structure." });

    const ai = template ? { input: { not_an_offer: false, offers: template.offers }, provider: "template", model: "xlsx", attempts: [], usage: null, stop: null }
      : await readWithAI(content);
    if (ai.input?.not_an_offer || !Array.isArray(ai.input?.offers) || !ai.input.offers.length)
      throw new Error(template?.rowErrors?.length ? template.rowErrors.join(" | ").slice(0, 280) : "لم نجد عرض رحلة في هذا المحتوى");

    const prof = imp.submitted_by ? (await rest(`profiles?id=eq.${imp.submitted_by}&select=role`))[0] : null;
    const ctx: Context = { company_id: imp.company_id, submitted_by: imp.submitted_by,
      listed_by: prof?.role === "wijha_scout" || prof?.role === "admin" || prof?.role === "wijha_admin" ? "wijha" : "company",
      import_id: importId, source_kind: imp.vault_ext ? imp.vault_ext : imp.file_path ? ext(imp.file_path) : imp.url ? "url" : imp.kind === "voice" ? "voice" : "text",
      source_file: imp.file_path ?? (imp.vault_file_id ? `vault:${imp.vault_file_id}` : null), source_url: imp.url ?? null };

    const created: { offer_id: string; title_ar: string; checks: any[] }[] = [];
    for (const o of ai.input.offers.slice(0, template ? 50 : 10)) {
      const m = mapOffer(o, ctx);
      const [row] = await rest("offers", { method: "POST", body: JSON.stringify(m.offer) });
      const oid = row.id; made.push(oid);
      if (m.items.length) await rest("offer_items", { method: "POST", body: JSON.stringify(m.items.map((x) => ({ ...x, offer_id: oid }))) });
      if (m.hotels.length) await rest("offer_hotels", { method: "POST", body: JSON.stringify(m.hotels.map((x) => ({ ...x, offer_id: oid }))) });
      if (m.notes.length) await rest("offer_notes", { method: "POST", body: JSON.stringify(m.notes.map((x) => ({ ...x, offer_id: oid }))) });
      for (const s of m.stages) {
        const { items, ...stage } = s;
        const [st] = await rest("offer_stages", { method: "POST", body: JSON.stringify({ ...stage, offer_id: oid }) });
        if (items.length) await rest("offer_stage_items", { method: "POST", body: JSON.stringify(items.map((x) => ({ ...x, stage_id: st.id }))) });
      }
      created.push({ offer_id: oid, title_ar: m.offer.title_ar, checks: m.checks });
    }
    await patchImport(importId, { status: "extracted", result_offer_id: created[0].offer_id,
      payload: { created, rowErrors: template?.rowErrors ?? [], provider: ai.provider, model: ai.model, attempts: ai.attempts, usage: ai.usage, stop: ai.stop, at: new Date().toISOString() } });
    return json({ ok: true, created });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).slice(0, 300);
    // never leave half-saved offers behind (children cascade)
    if (made.length) await rest(`offers?id=in.(${made.join(",")})`, { method: "DELETE" }).catch(() => {});
    const attempts = (e as any)?.attempts;
    await patchImport(importId, { status: "failed", error: msg, ...(attempts ? { payload: { attempts, at: new Date().toISOString() } } : {}) }).catch(() => {});
    return json({ error: msg }, 422);
  }
}

