import { json, readJson, userFromSession, sameOrigin, classKey, rateLimited, noteEvent, actingAs, AD_ID } from '../../../src/lib.js';
// POST { id, keys: [class keys], role?: 'student'|'teacher', as?: childId } -> any signed-in person asks to join an approved school.
// As a student (or, with `as`, for a child they are guardian of) the classes' teachers approve; as a teacher the owner approves.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const act = await actingAs(env, u, b.as); if (!act) return json({ ok: false, error: 'forbidden' }, 403);
  const teacher = b.role === 'teacher' && !act.guardian; const me = String(act.user.email).toLowerCase(); if (me === row.owner_email) return json({ ok: false, error: 'is_owner' }, 400);
  const key = 'enroll:' + u.id; if (await rateLimited(env, key, 40, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).map(classKey).filter(Boolean))].slice(0, 20); if (!keys.length && !teacher) return json({ ok: false, error: 'no_class' }, 400);
  const cs = (await env.DB.prepare('SELECT key, name FROM classes WHERE listing_id = ?').bind(row.id).all()).results || []; const names = Object.fromEntries(cs.map((c) => [c.key, c.name])); if (keys.some((k) => !names[k])) return json({ ok: false, error: 'bad_class' }, 400);
  const mem = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, me).first(); const now = Date.now();
  if (teacher) {
    // asks the owner to be let in as a teacher; `grade` keeps which classes they would like to teach
    if (mem && (mem.role !== 'manager' || mem.status === 'active')) return json({ ok: false, error: 'already_other_role' }, 409);
    await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?1, ?2, ?2, ?3, 'manager', 'pending', ?4) ON CONFLICT (listing_id, email) DO UPDATE SET status = 'pending', grade = excluded.grade").bind(row.id, me, now, keys.map((k) => names[k]).join(', ').slice(0, 200)).run();
    return json({ ok: true, status: 'pending' });
  }
  if (mem && mem.role !== 'student') return json({ ok: false, error: 'already_other_role' }, 409);
  if (!mem) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'pending', '')").bind(row.id, me, String(u.email).toLowerCase(), now).run();
  else if (mem.status === 'rejected') await env.DB.prepare("UPDATE listing_members SET status = 'pending' WHERE listing_id = ? AND email = ?").bind(row.id, me).run();
  for (const k of keys) await env.DB.prepare("INSERT INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'pending', ?) ON CONFLICT (listing_id, class_key, email) DO UPDATE SET status = CASE WHEN class_students.status = 'active' THEN 'active' ELSE 'pending' END").bind(row.id, k, me, now).run();
  return json({ ok: true, status: 'pending' });
}
