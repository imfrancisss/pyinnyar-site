import { json, readJson, userFromSession, spaceRole, sameOrigin, normEmail, rateLimited, noteEvent, sendMail, AD_ID } from '../../../src/lib.js';
// POST { id, action: add|remove, email, role? }  (owner only) -> adds or removes a TEACHER (role 'manager', default) or a MANAGER (role 'secretary').
// Adding someone who already has the other staff role switches them.
// Which classes a teacher runs is set with /api/space/classes (assign). Students are handled there too.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if ((await spaceRole(env, u, row)) !== 'owner') return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  const email = normEmail(b.email); if (!email) return json({ ok: false, error: 'bad_email' }, 400);
  if (b.action === 'remove') {
    await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role IN ('manager', 'secretary')").bind(row.id, email).run();
    await env.DB.prepare('DELETE FROM class_teachers WHERE listing_id = ? AND email = ?').bind(row.id, email).run(); return json({ ok: true });
  }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  if (email === row.owner_email || email === String(u.email).toLowerCase()) return json({ ok: false, error: 'is_owner' }, 400);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ?').bind(row.id).first()).n; if (n >= 600) return json({ ok: false, error: 'too_many' }, 400);
  const key = 'member:' + u.id; if (await rateLimited(env, key, 60, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const had = await env.DB.prepare('SELECT role FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).first();
  if (had && had.role === 'student') return json({ ok: false, error: 'already_other_role' }, 409);
  const role = b.role === 'secretary' ? 'secretary' : 'manager';   // stored value: secretary = Manager, manager = Teacher
  if (had && had.role !== role) { await env.DB.prepare('UPDATE listing_members SET role = ? WHERE listing_id = ? AND email = ?').bind(role, row.id, email).run(); if (role === 'secretary') await env.DB.prepare('DELETE FROM class_teachers WHERE listing_id = ? AND email = ?').bind(row.id, email).run(); }
  if (!had) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, ?, 'active', '')").bind(row.id, email, String(u.email).toLowerCase(), Date.now(), role).run();
  if (!had || had.role !== role) {
    if (role === 'secretary') await sendMail(env, email, `You are now a manager of ${row.name}`, `Hello,\n\n${u.name} made you a manager of "${row.name}" on Pyin Nyar. Managers run the school day to day: students, announcements, the calendar, the school's public page and its pictures, comments and messages.\n\nOpen pyinnyar.app, go to Profile, sign in as a teacher with this email (${email}), then tap School.`);
    else await sendMail(env, email, `You were added as a teacher of ${row.name}`, `Hello,\n\n${u.name} added you as a teacher of "${row.name}" on Pyin Nyar. The school will choose which classes you run. Teachers can post announcements and events to their own classes and manage the students in them.\n\nOpen pyinnyar.app, go to Profile, sign in as a teacher with this email (${email}), then tap School.`);
  }
  return json({ ok: true });
}
