import { sha256, rateLimited, noteEvent, AD_ID, httpUrl } from '../../../src/lib.js';

// GET /api/ads/go?id=...  -> counts a click, then sends the visitor to the advertiser's link.
// It only ever redirects to the link stored (and checked) when the ad was submitted.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  const home = new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
  if (!AD_ID.test(id)) return home;
  const row = await env.DB.prepare("SELECT link_url FROM ads WHERE id = ? AND status = 'active' AND starts_at <= ? AND ends_at > ?").bind(id, Date.now(), Date.now()).first();
  const target = row ? httpUrl(row.link_url) : null; if (!target) return home;
  const key = 'click:' + (await sha256(request.headers.get('CF-Connecting-IP') || 'unknown')).slice(0, 24);
  if (!(await rateLimited(env, key, 60, 3600 * 1000))) { await noteEvent(env, key); await env.DB.prepare('UPDATE ads SET clicks = clicks + 1 WHERE id = ?').bind(id).run(); }
  return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
