import { json, readJson, validAd, sha256, rateLimited, noteEvent, sameOrigin, sendMail } from '../../../src/lib.js';

// POST (advertiser form) -> saves the request as 'pending'. Nothing is shown until an admin approves it.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const body = await readJson(request); const v = validAd(body); if (v.error) return json({ ok: false, error: v.error }, 400);
  const a = v.ad;
  const ipKey = 'adsub:ip:' + (await sha256(request.headers.get('CF-Connecting-IP') || 'unknown')).slice(0, 24);
  const emKey = 'adsub:em:' + (await sha256(a.email)).slice(0, 24);
  if (await rateLimited(env, ipKey, 5, 3600 * 1000) || await rateLimited(env, emKey, 5, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429);
  const pend = await env.DB.prepare("SELECT COUNT(*) AS n FROM ads WHERE status = 'pending'").first();
  if (pend && pend.n >= 300) return json({ ok: false, error: 'busy' }, 503);
  await noteEvent(env, ipKey); await noteEvent(env, emKey);
  const id = crypto.randomUUID(); const now = Date.now();
  await env.DB.prepare('INSERT INTO ads (id, status, placement, business, contact_name, contact_phone, contact_email, title, body, button_text, link_url, image_url, city, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, 'pending', a.placement, a.business, a.contactName, a.phone, a.email, a.title, a.body, a.buttonText, a.link, a.imageUrl, a.city, a.note, now, now).run();
  // best-effort heads-up to the first admin
  const admin = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
  if (admin) await sendMail(env, admin, 'New Pyin Nyar ad request: ' + a.business, `A new ad request is waiting for review.\n\nBusiness: ${a.business}\nPlacement: ${a.placement}\nTitle: ${a.title}\n\nOpen the Admin page on pyinnyar.app to approve or reject it.`);
  return json({ ok: true });
}
