// Fixed-format Excel template: no AI, no cost, exact. One row = one offer. See wijha-offers-template.xlsx.
// A workbook is treated as the template when its first sheet has the headers "category" and "title_ar".
import { CATEGORIES } from "./schema.ts";

const CATS_AR: Record<string, string> = { "عمرة": "umrah", "حج": "hajj", "رحلة خارجية": "tours", "رحلات خارجية": "tours", "رحلة": "tours" };
const YES = /^(yes|y|true|1|نعم|ايوه|أيوه|مشمول)$/i, NO = /^(no|n|false|0|لا|غير مشمول)$/i;
const s = (v: unknown) => (v == null ? "" : String(v)).trim();
const lines = (v: unknown) => s(v).split(/\r?\n|;|؛/).map((x) => x.trim()).filter(Boolean);
const num = (v: unknown) => { const t = s(v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s٬،]/g, ""); const n = Number(t); return t && Number.isFinite(n) && n > 0 ? n : null; };
// Excel gives real dates as numbers or Date objects; text stays text
const day = (v: unknown, XLSX: any): string | null => {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 40000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);   // Excel serial day number
  const t = s(v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

export function parseTemplate(XLSX: any, wb: any): { offers: any[]; rowErrors: string[] } | null {
  const sheet = wb.Sheets[wb.SheetNames[0]]; if (!sheet) return null;
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" });
  const hi = rows.findIndex((r) => r.map((c) => s(c).toLowerCase()).includes("title_ar") && r.map((c) => s(c).toLowerCase()).includes("category"));
  if (hi < 0) return null;
  const head = rows[hi].map((c) => s(c).toLowerCase());
  const offers: any[] = [], rowErrors: string[] = [];
  for (let i = hi + 1; i < rows.length && offers.length < 50; i++) {
    const r = rows[i]; const g = (k: string) => r[head.indexOf(k)];
    if (!r.some((c: unknown) => s(c))) continue;
    const first = s(r[0]); if (/^(مثال|example|#)/i.test(first)) continue;    // explanation / example rows are skipped
    const n = i + 1, title = s(g("title_ar"));
    if (!title) { rowErrors.push(`الصف ${n}: لا يوجد عنوان عربي — تم تخطيه`); continue; }
    const cr = s(g("category")).toLowerCase(), category = (CATEGORIES as readonly string[]).includes(cr) ? cr : CATS_AR[s(g("category"))] ?? "tours";
    const checks: { field: string; problem_ar: string }[] = [];
    if (!(CATEGORIES as readonly string[]).includes(cr) && !CATS_AR[s(g("category"))]) checks.push({ field: "category", problem_ar: `النوع "${s(g("category"))}" غير معروف — اعتُبر رحلة خارجية` });
    const cur = s(g("currency")).toUpperCase() || "EGP";
    const fl = s(g("flights_included"));
    const hotels = lines(g("hotels")).map((l) => { const [hotel_name, city_ar, nights, stars] = l.split("|").map((x) => x.trim());
      return { hotel_name, city_ar: city_ar || "—", nights: num(nights), stars: num(stars) }; }).filter((h) => h.hotel_name);
    const stages = lines(g("itinerary")).map((l) => { const k = l.indexOf(":"); const label = k > 0 ? l.slice(0, k).trim() : ""; const text = (k > 0 ? l.slice(k + 1) : l).trim();
      return { day_label: label || null, title_ar: label || text.slice(0, 60), items: [{ cat: "sight", text_ar: text }] }; });
    const notes = [
      ...lines(g("visa_docs")).map((t) => ({ kind: "visa_doc", text_ar: t })),
      ...lines(g("cancel")).map((t) => { const k = t.indexOf(":"); return { kind: "cancel", label_ar: k > 0 ? t.slice(0, k).trim() : null, text_ar: (k > 0 ? t.slice(k + 1) : t).trim() }; }),
      ...lines(g("notes")).map((t) => ({ kind: "note", text_ar: t })),
      ...s(g("faq")).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const k = l.search(/[?؟]/); return k > 0 ? { kind: "faq", label_ar: l.slice(0, k + 1).trim(), text_ar: l.slice(k + 1).replace(/^[\s|:-]+/, "").trim() } : null; })
        .filter((x): x is { kind: string; label_ar: string; text_ar: string } => !!x && !!x.text_ar),
    ];
    offers.push({
      category, title_ar: title, title_en: s(g("title_en")) || null, dest_ar: s(g("dest_ar")) || null, dest_en: s(g("dest_en")) || null,
      brief_ar: s(g("brief_ar")) || null, dates_text_ar: s(g("dates_text_ar")) || null,
      starts_on: day(g("starts_on"), XLSX), ends_on: day(g("ends_on"), XLSX), price_valid_until: day(g("price_valid_until"), XLSX),
      days: num(g("days")), nights: num(g("nights")), currency: cur,
      prices: { quad: num(g("price_quad")), triple: num(g("price_triple")), double: num(g("price_double")), single: num(g("price_single")),
        child_bed: num(g("price_child_bed")), child_nobed: num(g("price_child_nobed")) },
      deposit: num(g("deposit")), seats_total: num(g("seats_total")), flights_included: YES.test(fl) ? true : NO.test(fl) ? false : null,
      stages, hotels, notes,
      includes: lines(g("includes")).map((t) => ({ text_ar: t })), excludes: lines(g("excludes")).map((t) => ({ text_ar: t })),
      checks,
    });
  }
  return { offers, rowErrors };
}

