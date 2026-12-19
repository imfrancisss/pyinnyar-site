import { json, PLACEMENTS, adView } from '../../../src/lib.js';

// GET /api/ads?placements=banner,sponsored_school,sponsored_class&city=Yangon -> { ads: { banner: [...], ... } }
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const wanted = (url.searchParams.get('placements') || 'banner').split(',').map((s) => s.trim()).filter((p) => PLACEMENTS.includes(p));
  const out = {}; PLACEMENTS.forEach((p) => { out[p] = []; });
  if (!wanted.length) return json({ ok: true, ads: out });
  const city = (url.searchParams.get('city') || '').slice(0, 60).toLowerCase(); const now = Date.now();
  const marks = wanted.map(() => '?').join(',');
  const rows = await env.DB.prepare(`SELECT id, placement, business, title, body, button_text, image_url FROM ads WHERE status = 'active' AND starts_at <= ? AND ends_at > ? AND placement IN (${marks}) AND (city = '' OR lower(city) = ?) ORDER BY RANDOM() LIMIT 40`)
    .bind(now, now, ...wanted, city).all();
  const cap = { banner: 5, sponsored_school: 6, sponsored_class: 6 };
  for (const r of rows.results || []) if (out[r.placement].length < cap[r.placement]) out[r.placement].push(adView(r));
  return json({ ok: true, ads: out });
}
