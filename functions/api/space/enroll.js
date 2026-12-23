import { json, readJson, userFromSession, sameOrigin, classKey, rateLimited, noteEvent, AD_ID } from '../../../src/lib.js';
// POST { id, keys:[class keys] } -> a signed-in student asks to join one or more classes of an approved school.
// A student may belong to many schools. Teachers of those classes (or the owner) approve in the People tab.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const me = String(u.email).toLowerCase(); if (me === row.owner_email) return json({ ok: false, error: 'is_owner' }, 400);
  const key = 'enroll:' + u.id; if (await rateLimited(env, key, 40, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).map(classKey).filter(Boolean))].slice(0, 20); if (!keys.length) return json({ ok: false, error: 'no_class' }, 400);
  for (const k of keys) { const c = await env.DB.prepare('SELECT 1 AS x FROM classes WHERE listing_id = ? AND key = ?').bind(row.id, k).first(); if (!c) return json({ ok: false, error: 'bad_class' }, 400); }
  const mem = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, me).first();
  if (mem && mem.role !== 'student') return json({ ok: false, error: 'already_other_role' }, 409);
  const now = Date.now();
  if (!mem) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'pending', '')").bind(row.id, me, me, now).run();
  for (const k of keys) await env.DB.prepare("INSERT OR IGNORE INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'pending', ?)").bind(row.id, k, me, now).run();
  return json({ ok: true, status: mem && mem.status === 'active' ? 'pending' : 'pending' });
}
