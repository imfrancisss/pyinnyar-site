import { json, readJson, sha256, rateLimited, noteEvent, sameOrigin, AD_ID } from '../../../src/lib.js';

// POST { ids: [...] } -> counts one impression for each active ad shown (max 10 per call)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false }, 403);
  const body = await readJson(request); const ids = body && Array.isArray(body.ids) ? [...new Set(body.ids.filter((i) => typeof i === 'string' && AD_ID.test(i)))].slice(0, 10) : [];
  if (!ids.length) return json({ ok: true, counted: 0 });
  const key = 'view:' + (await sha256(request.headers.get('CF-Connecting-IP') || 'unknown')).slice(0, 24);
  if (await rateLimited(env, key, 120, 3600 * 1000)) return json({ ok: true, counted: 0 });
  await noteEvent(env, key);
  const marks = ids.map(() => '?').join(',');
  const r = await env.DB.prepare(`UPDATE ads SET impressions = impressions + 1 WHERE status = 'active' AND id IN (${marks})`).bind(...ids).run();
  return json({ ok: true, counted: r.meta ? r.meta.changes : 0 });
}
