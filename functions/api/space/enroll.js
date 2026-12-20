import { json, readJson, userFromSession, sameOrigin, validClass, rateLimited, noteEvent, AD_ID } from '../../../src/lib.js';
// POST { id, grade? } -> a signed-in student asks to join an approved school (teachers then approve in the People tab)
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const me = String(u.email).toLowerCase(); if (me === row.owner_email) return json({ ok: false, error: 'is_owner' }, 400);
  const key = 'enroll:' + u.id; if (await rateLimited(env, key, 20, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const had = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, me).first();
  if (had) return json({ ok: true, status: had.status });
  await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'pending', ?)").bind(row.id, me, me, Date.now(), validClass(b.grade)).run();
  return json({ ok: true, status: 'pending' });
}
