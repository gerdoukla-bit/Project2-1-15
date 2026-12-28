import { CATEGORIES, CURRENCIES, ITEM_CATS, NOTE_KINDS } from "./schema.ts";

// Everything coming back from the model is treated as untrusted input: clamp, whitelist, trim.
const str = (v: unknown, max = 400): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  return s ? s.slice(0, max) : null;
};
const num = (v: unknown, max = 1e8): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string"
    ? Number(v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s٬،]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 && n < max ? Math.round(n * 100) / 100 : null;
};
const int = (v: unknown, max = 400): number | null => { const n = num(v, max); return n == null ? null : Math.round(n); };
const date = (v: unknown): string | null => {
  const s = str(v, 10); if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z"); const y = d.getUTCFullYear();
  return isNaN(d.getTime()) || y < 2024 || y > 2035 ? null : s;
};
const pick = <T extends string>(v: unknown, allowed: readonly T[], dflt: T | null = null): T | null =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? v as T : dflt;
const arr = (v: unknown, max = 60): any[] => Array.isArray(v) ? v.slice(0, max) : [];

export type Context = { company_id: string; submitted_by: string | null; listed_by: "company" | "wijha" | "agent";
  import_id: string; source_kind: string; source_file: string | null; source_url: string | null };

export function mapOffer(o: any, ctx: Context) {
  const checks: { field: string; problem_ar: string }[] = arr(o?.checks, 40)
    .map((c) => ({ field: str(c?.field, 60) ?? "?", problem_ar: str(c?.problem_ar, 300) ?? "" })).filter((c) => c.problem_ar);
  const category = pick(o?.category, CATEGORIES, "tours")!;
  const sub = str(o?.sub_category, 30);
  const currency = pick(o?.currency, CURRENCIES, "EGP")!;
  const p = o?.prices ?? {};
  const prices = { price_quad: num(p.quad), price_triple: num(p.triple), price_double: num(p.double), price_single: num(p.single),
                   price_child_bed: num(p.child_bed), price_child_nobed: num(p.child_nobed) };
  if (!Object.values(prices).some((x) => x != null)) checks.push({ field: "prices", problem_ar: "لا يوجد سعر — أضف السعر قبل النشر" });
  const starts_on = date(o?.starts_on), ends_on = date(o?.ends_on), valid = date(o?.price_valid_until), reg = date(o?.registration_deadline);
  const expires_on = valid ?? reg ?? starts_on;
  if (!expires_on) checks.push({ field: "dates", problem_ar: "لا يوجد تاريخ ميلادي واضح — حدّد تاريخ انتهاء العرض حتى لا يبقى ظاهراً بعد موعده" });

  const stages = arr(o?.stages, 40).map((s, i) => ({
    sort_order: i, title_ar: str(s?.title_ar, 160) ?? `اليوم ${i + 1}`, title_en: str(s?.title_en, 160), day_label: str(s?.day_label, 40),
    items: arr(s?.items, 40).map((it, j) => ({ block_order: 0, sort_order: j, item_cat: pick(it?.cat, ITEM_CATS, "sight"),
      text_ar: str(it?.text_ar, 300) ?? "", text_en: str(it?.text_en, 300) })).filter((it) => it.text_ar),
  }));
  const items = [
    ...arr(o?.includes, 60).map((it) => ({ kind: "include", it })), ...arr(o?.excludes, 60).map((it) => ({ kind: "exclude", it })),
  ].map(({ kind, it }, k) => ({ kind, item_cat: pick(it?.cat, ITEM_CATS, null), text_ar: str(it?.text_ar, 300) ?? "",
    text_en: str(it?.text_en, 300), price_text: str(it?.price_text, 40), sort_order: k })).filter((x) => x.text_ar);
  const hotels = arr(o?.hotels, 12).map((h, k) => ({ sort_order: k, hotel_name: str(h?.hotel_name, 160) ?? "", city_ar: str(h?.city_ar, 80) ?? "—",
    city_en: str(h?.city_en, 80), nights: int(h?.nights, 60), distance_m: int(h?.distance_m, 50000),
    note_ar: [h?.stars ? `${int(h.stars, 7)}★` : null, str(h?.note_ar, 200)].filter(Boolean).join(" · ") || null })).filter((h) => h.hotel_name);
  const rawNotes = arr(o?.notes, 30).map((n) => ({ kind: pick(n?.kind, NOTE_KINDS, "note")!, label_ar: str(n?.label_ar, n?.kind === "faq" ? 200 : 80),
    text_ar: str(n?.text_ar, 600) })).filter((n) => n.text_ar);
  // paid extras live in offer_items (kind 'addon'), the same place the editor puts them; offer_notes only accepts note/cancel/visa_doc/payment/faq
  rawNotes.filter((n) => n.kind === "addon").forEach((n) => items.push({ kind: "addon", item_cat: "optional",
    text_ar: [n.label_ar, n.text_ar].filter(Boolean).join(" — ").slice(0, 300), text_en: null, price_text: null, sort_order: items.length }));
  const notes = rawNotes.filter((n) => n.kind !== "addon").map((n, k) => ({ ...n, sort_order: k }));

  const offer = {
    company_id: ctx.company_id, category, sub_category: sub,
    title_ar: str(o?.title_ar, 140) ?? "عرض بدون عنوان", title_en: str(o?.title_en, 140),
    dest_ar: str(o?.dest_ar, 200), dest_en: str(o?.dest_en, 200), region_ar: str(o?.region_ar, 80), region_en: str(o?.region_en, 80),
    brief_ar: str(o?.brief_ar, 500), dates_text_ar: str(o?.dates_text_ar, 160),
    starts_on, ends_on, expires_on, price_valid_until: valid, registration_deadline: reg,
    days: int(o?.days, 90), nights: int(o?.nights, 90), currency, ...prices,
    egp_addon: num(o?.egp_addon), deposit: num(o?.deposit), flights_included: typeof o?.flights_included === "boolean" ? o.flights_included : null,
    flight_out_ar: str(o?.flight_out_ar, 300), flight_back_ar: str(o?.flight_back_ar, 300), arrival_city: str(o?.arrival_city, 80),
    meals_ar: str(o?.meals_ar, 200), mina_ar: category === "hajj" ? str(o?.mina_ar, 200) : null, seats_total: int(o?.seats_total, 2000),
    // workflow fields: never taken from the model
    status: "draft", review_state: "pending", visibility: "public", internal_only: false, is_sample: false,
    listed_by: ctx.listed_by, is_claimed: ctx.listed_by === "company", created_by: ctx.submitted_by,
    detail_level: stages.length ? "full" : "outline", intake_id: ctx.import_id,
    source_kind: ctx.source_kind, source_file: ctx.source_file, source_url: ctx.source_url,
  };
  return { offer, stages, items, hotels, notes, checks };
}

