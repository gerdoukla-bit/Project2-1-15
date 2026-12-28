// wijha-vault-bridge — the ONLY place in the main project that talks to the file vault.
// A signed-in company user (or Wijha admin) asks for: an upload link, the list of their uploaded files, or "turn this file into offers".
// The shared secret never leaves this function. Browsers never see the vault API.
// Secrets: VAULT_API_URL (https://<vault-ref>.supabase.co/functions/v1/vault-api), VAULT_SHARED_SECRET, optional UPLOAD_PAGE_URL.
const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const SB = () => env("SUPABASE_URL"), SERVICE = () => env("SUPABASE_SERVICE_ROLE_KEY"), ANON = () => env("SUPABASE_ANON_KEY");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f-]{36}$/i;
const ADMIN = ["admin", "wijha_admin", "wijha_scout"];

async function rest(path: string, init: RequestInit = {}, key = SERVICE(), bearer = SERVICE()) {
  const r = await fetch(`${SB()}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) } });
  const t = await r.text(); const b = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`db ${r.status}: ${(b && (b.message || b.hint)) || t}`.slice(0, 200));
  return b;
}
async function vault(body: Record<string, unknown>) {
  const url = env("VAULT_API_URL"), secret = env("VAULT_SHARED_SECRET");
  if (!url || secret.length < 32) throw Object.assign(new Error("vault not configured"), { status: 503 });
  let r: Response;
  try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-vault-secret": secret }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) }); }
  catch (e) { throw Object.assign(new Error(`vault unreachable: ${String((e as Error).message ?? e).slice(0, 80)}`), { status: 502, vault: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`vault ${r.status}: ${j?.error || "no detail"}`), { status: r.status === 404 && j?.error === "not found" ? 404 : 502, vault: true });
  return j;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "sign in first" }, 401);
  const b = await req.json().catch(() => ({}));
  try {
    // who is calling? the database's own rules answer using the caller's token
    const me = (await rest("profiles?select=id,role,company_id&limit=1", {}, ANON(), jwt).catch(() => []))?.[0];
    if (!me) return json({ error: "not allowed" }, 403);
    let company = me.company_id as string | null;
    if (ADMIN.includes(me.role) && UUID.test(String(b.company_id ?? ""))) company = b.company_id;   // staff may act for a company they pick
    if (!company) return json({ error: "no company" }, 403);
    const actor = `${ADMIN.includes(me.role) ? "staff" : "company"}:${me.id}`;

    switch (b.action) {
      case "issue_link": {
        const out = await vault({ action: "issue_token", purpose: "offer_intake", owner_ref: company, label: String(b.label ?? "").slice(0, 80) || null,
          max_files: Math.min(Math.max(Number(b.max_files ?? 5), 1), 20), ttl_hours: Math.min(Math.max(Number(b.ttl_hours ?? 72), 1), 168), actor });
        const base = env("UPLOAD_PAGE_URL", "https://wijha-upload.vercel.app/").replace(/#.*$/, "");
        return json({ ok: true, url: `${base}#t=${out.token}`, expires_at: out.expires_at, token_id: out.token_id });
      }
      case "revoke_link": {
        if (!UUID.test(String(b.token_id ?? ""))) return json({ error: "token_id" }, 400);
        await vault({ action: "revoke_token", token_id: b.token_id, actor }); return json({ ok: true });
      }
      case "list": {
        const out = await vault({ action: "list_files", owner_ref: company, purpose: "offer_intake", actor });
        const files: any[] = out.files ?? [];
        const ids = files.map((f) => f.id).filter((x) => UUID.test(String(x)));
        const used = ids.length ? await rest(`wijha_imports?vault_file_id=in.(${ids.join(",")})&select=vault_file_id,status,id`) : [];
        const by: Record<string, any> = {}; for (const u of used) by[u.vault_file_id] = u;
        return json({ ok: true, files: files.map((f) => ({ ...f, import_id: by[f.id]?.id ?? null, import_status: by[f.id]?.status ?? null })) });
      }
      case "import": {
        if (!UUID.test(String(b.file_id ?? ""))) return json({ error: "file_id" }, 400);
        const out = await vault({ action: "list_files", owner_ref: company, purpose: "offer_intake", actor });   // the file must belong to THIS company
        const f = (out.files ?? []).find((x: any) => x.id === b.file_id);
        if (!f) return json({ error: "not found" }, 404);
        if (f.status === "flagged") return json({ error: "file was flagged by the security check" }, 422);
        const prev = await rest(`wijha_imports?vault_file_id=eq.${b.file_id}&status=neq.failed&select=id,status`);
        if (prev.length) return json({ ok: true, import_id: prev[0].id, existing: true });
        const ext = String(f.ext || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "file";
        const [row] = await rest("wijha_imports", { method: "POST", body: JSON.stringify({ company_id: company, submitted_by: me.id, kind: ext, status: "queued",
          vault_file_id: b.file_id, vault_ext: ext, title_hint: String(f.original_name ?? "").slice(0, 120) || null, note: "vault" }) });
        return json({ ok: true, import_id: row.id });
      }
      default: return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    const err = e as Error & { status?: number };
    // 502 = the vault refused or could not be reached (the message says why, e.g. "vault 403: forbidden" = the two shared secrets differ)
    return json({ error: String(err.message ?? e).slice(0, 200) }, err.status === 503 ? 503 : err.status === 404 ? 404 : err.status === 502 ? 502 : 500);
  }
}

