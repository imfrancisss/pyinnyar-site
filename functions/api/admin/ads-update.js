import { json, readJson, userFromSession, isAdmin, sameOrigin, adAdminView, AD_ID } from '../../../src/lib.js';

// POST { id, action: approve|reject|pause|resume|end, days? }   (admins only)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const ad = await env.DB.prepare('SELECT * FROM ads WHERE id = ?').bind(b.id).first(); if (!ad) return json({ ok: false, error: 'not_found' }, 404);
  const now = Date.now(); let sql = null; let args = [];
  if (b.action === 'approve' && (ad.status === 'pending' || ad.status === 'rejected')) {
    const days = Math.floor(Number(b.days)); if (!(days >= 1 && days <= 365)) return json({ ok: false, error: 'bad_days' }, 400);
    sql = "UPDATE ads SET status = 'active', starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?"; args = [now, now + days * 86400000, now, ad.id];
  } else if (b.action === 'reject' && ad.status === 'pending') { sql = "UPDATE ads SET status = 'rejected', updated_at = ? WHERE id = ?"; args = [now, ad.id]; }
  else if (b.action === 'pause' && ad.status === 'active') { sql = "UPDATE ads SET status = 'paused', updated_at = ? WHERE id = ?"; args = [now, ad.id]; }
  else if (b.action === 'resume' && ad.status === 'paused' && ad.ends_at > now) { sql = "UPDATE ads SET status = 'active', updated_at = ? WHERE id = ?"; args = [now, ad.id]; }
  else if (b.action === 'end' && (ad.status === 'active' || ad.status === 'paused')) { sql = "UPDATE ads SET status = 'ended', updated_at = ? WHERE id = ?"; args = [now, ad.id]; }
  if (!sql) return json({ ok: false, error: 'bad_action' }, 400);
  await env.DB.prepare(sql).bind(...args).run();
  return json({ ok: true, ad: adAdminView(await env.DB.prepare('SELECT * FROM ads WHERE id = ?').bind(ad.id).first()) });
}
