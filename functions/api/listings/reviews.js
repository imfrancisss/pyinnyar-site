import { json, readJson, userFromSession, spaceRole, spaceAccess, sameOrigin, cleanText, rateLimited, noteEvent, AD_ID } from '../../../src/lib.js';

// GET ?id=            -> the reviews of an approved school or tuition (public), plus whether the signed-in person may write one.
// POST {id, rating, body} -> add or replace my review. POST {id, action:'remove'} -> remove mine (an admin can also pass reviewId).
// Only students who belong to the school can review it; the owner and teachers cannot review their own school.
async function mayReview(env, u, row) {
  if (!u || !row) return false;
  if (await spaceRole(env, u, row)) return false;
  const a = await spaceAccess(env, u, row);
  return !!(a && a.role === 'student');
}
const isAdmin = (env, u) => !!u && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).includes(String(u.email || '').toLowerCase());

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!AD_ID.test(id)) return json({ ok: false, error: 'not_found' }, 404);
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const u = await userFromSession(request, env);
  const rs = await env.DB.prepare('SELECT id, user_id, name, rating, body, created_at FROM reviews WHERE listing_id = ? ORDER BY created_at DESC LIMIT 50').bind(id).all();
  const list = rs.results || [];
  const agg = await env.DB.prepare('SELECT COUNT(*) AS n, AVG(rating) AS a FROM reviews WHERE listing_id = ?').bind(id).first();
  const mine = u ? list.find((x) => x.user_id === u.id) : null;
  return json({ ok: true, count: (agg && agg.n) || 0, rating: agg && agg.a ? Math.round(agg.a * 10) / 10 : 0, canReview: await mayReview(env, u, row),
    mine: mine ? { rating: mine.rating, body: mine.body } : null,
    reviews: list.map((x) => ({ id: x.id, name: x.name, rating: x.rating, body: x.body, createdAt: x.created_at, mine: !!(u && x.user_id === u.id), canDelete: !!(u && (x.user_id === u.id || isAdmin(env, u))) })) }, 200, { 'Cache-Control': 'no-store' });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if (b.action === 'remove') {
    if (b.reviewId && isAdmin(env, u)) { await env.DB.prepare('DELETE FROM reviews WHERE id = ? AND listing_id = ?').bind(String(b.reviewId), row.id).run(); return json({ ok: true }); }
    if (b.reviewId) await env.DB.prepare('DELETE FROM reviews WHERE id = ? AND listing_id = ? AND user_id = ?').bind(String(b.reviewId), row.id, u.id).run();
    else await env.DB.prepare('DELETE FROM reviews WHERE listing_id = ? AND user_id = ?').bind(row.id, u.id).run();
    return json({ ok: true });
  }
  if (!(await mayReview(env, u, row))) return json({ ok: false, error: 'forbidden' }, 403);
  const rating = parseInt(b.rating, 10); if (!(rating >= 1 && rating <= 5)) return json({ ok: false, error: 'bad_rating' }, 400);
  const body = cleanText(b.body, 600);
  const rk = 'review:' + u.id; if (await rateLimited(env, rk, 20, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, rk);
  const old = await env.DB.prepare('SELECT id FROM reviews WHERE listing_id = ? AND user_id = ?').bind(row.id, u.id).first();
  if (old) await env.DB.prepare('UPDATE reviews SET rating = ?, body = ?, name = ?, created_at = ? WHERE id = ?').bind(rating, body, String(u.name || '').slice(0, 80), Date.now(), old.id).run();
  else await env.DB.prepare('INSERT INTO reviews (id, listing_id, user_id, name, rating, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, u.id, String(u.name || '').slice(0, 80), rating, body, Date.now()).run();
  return json({ ok: true });
}
