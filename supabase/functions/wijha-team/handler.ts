// wijha-team — a company ADMIN manages the company's AGENTS: list, create an account, switch on/off, delete.
// Two company roles only: company_admin (admin) and company_staff (agent). Wijha staff may act for a company by passing company_id.
// Uses the service key (to create sign-in accounts) but only after the database itself confirms who the caller is (their own token + RLS).
const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const SB = () => env("SUPABASE_URL"), SERVICE = () => env("SUPABASE_SERVICE_ROLE_KEY"), ANON = () => env("SUPABASE_ANON_KEY");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f-]{36}$/i, EMAIL = /^[^\s@]{1,64}@[^\s@]{1,120}\.[^\s@]{2,}$/;
const STAFF = ["admin", "wijha_admin"];

async function rest(path: string, init: RequestInit = {}, key = SERVICE(), bearer = SERVICE()) {
  const r = await fetch(`${SB()}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) } });
  const t = await r.text(); const b = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`db ${r.status}: ${(b && (b.message || b.hint)) || t}`.slice(0, 200));
  return b;
}
async function auth(path: string, init: RequestInit) {
  const r = await fetch(`${SB()}/auth/v1/${path}`, { ...init, headers: { apikey: SERVICE(), Authorization: `Bearer ${SERVICE()}`, "Content-Type": "application/json" } });
  const t = await r.text(); const b = t ? JSON.parse(t) : {};
  if (!r.ok) throw Object.assign(new Error(String(b.msg || b.message || b.error_description || `auth ${r.status}`).slice(0, 160)), { status: r.status === 422 || r.status === 409 ? 409 : 500 });
  return b;
}
function tempPassword(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(r, (x) => a[x % a.length]).join("") + "7";
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "sign in first" }, 401);
  const b = await req.json().catch(() => ({}));
  try {
    const me = (await rest("profiles?select=id,role,company_id,is_active&limit=1", {}, ANON(), jwt).catch(() => []))?.[0];
    if (!me || me.is_active === false) return json({ error: "not allowed" }, 403);
    const isStaff = STAFF.includes(me.role);
    if (!isStaff && me.role !== "company_admin" && me.role !== "company") return json({ error: "only the company admin can manage agents" }, 403);
    let company = me.company_id as string | null;
    if (isStaff && UUID.test(String(b.company_id ?? ""))) company = b.company_id;
    if (!company) return json({ error: "no company" }, 403);

    const target = async (id: unknown) => {                       // an AGENT of THIS company, never an admin, never oneself
      if (!UUID.test(String(id ?? ""))) throw Object.assign(new Error("profile_id"), { status: 400 });
      const t = (await rest(`profiles?id=eq.${id}&select=id,role,company_id,email,name`))?.[0];
      if (!t || t.company_id !== company || t.role !== "company_staff" || t.id === me.id) throw Object.assign(new Error("not an agent of your company"), { status: 404 });
      return t;
    };

    switch (b.action) {
      case "list": {
        const rows = await rest(`profiles?company_id=eq.${company}&role=in.(company_admin,company_staff)&select=id,name,email,role,is_active,job_title,created_at&order=created_at`);
        return json({ ok: true, members: rows });
      }
      case "create_agent": {
        const email = String(b.email ?? "").trim().toLowerCase(), name = String(b.name ?? "").trim().slice(0, 80);
        if (!EMAIL.test(email)) return json({ error: "email" }, 400);
        if (name.length < 2) return json({ error: "name" }, 400);
        const count = (await rest(`profiles?company_id=eq.${company}&role=eq.company_staff&select=id`)).length;
        if (count >= 25) return json({ error: "agent limit reached" }, 409);
        const password = tempPassword();
        const u = await auth("admin/users", { method: "POST", body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name } }) });
        const id = u.id ?? u.user?.id; if (!UUID.test(String(id ?? ""))) throw new Error("account not created");
        await rest("profiles?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify({ id, email, name, role: "company_staff", company_id: company, is_active: true, job_title: String(b.job_title ?? "").slice(0, 60) || null }) });
        return json({ ok: true, id, email, temp_password: password });   // shown ONCE to the admin; the agent can change it with "forgot password"
      }
      case "set_active": {
        const t = await target(b.profile_id);
        await rest(`profiles?id=eq.${t.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !!b.active }), headers: { Prefer: "return=minimal" } });
        if (!b.active) await auth(`admin/users/${t.id}`, { method: "PUT", body: JSON.stringify({ ban_duration: "876000h" }) }).catch(() => {});   // an inactive agent cannot sign in at all
        else await auth(`admin/users/${t.id}`, { method: "PUT", body: JSON.stringify({ ban_duration: "none" }) }).catch(() => {});
        return json({ ok: true });
      }
      case "reset_password": {
        const t = await target(b.profile_id); const password = tempPassword();
        await auth(`admin/users/${t.id}`, { method: "PUT", body: JSON.stringify({ password }) });
        return json({ ok: true, temp_password: password });
      }
      case "delete_agent": {
        const t = await target(b.profile_id);
        await rest(`profiles?id=eq.${t.id}`, { method: "PATCH", body: JSON.stringify({ is_active: false, company_id: null }), headers: { Prefer: "return=minimal" } });   // history stays, access ends
        await auth(`admin/users/${t.id}`, { method: "DELETE", body: JSON.stringify({}) }).catch(async () => { await auth(`admin/users/${t.id}`, { method: "PUT", body: JSON.stringify({ ban_duration: "876000h" }) }); });
        return json({ ok: true });
      }
      default: return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    const err = e as Error & { status?: number };
    return json({ error: String(err.message ?? e).slice(0, 200) }, err.status === 400 ? 400 : err.status === 404 ? 404 : err.status === 409 ? 409 : 500);
  }
}

