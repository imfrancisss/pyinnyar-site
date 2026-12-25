import { LROW, json, readJson, userFromSession, spaceRole, sameOrigin, normEmail, rateLimited, noteEvent, sendMail, teacherPlan, AD_ID } from '../../../src/lib.js';
// POST { id, action: add|remove|approve|reject, email, role? }  (owner only) -> adds or removes a TEACHER (role 'manager', default) or a MANAGER (role 'secretary').
// Adding someone who already has the other staff role switches them.
// Which classes a teacher runs is set with /api/space/classes (assign). Students are handled there too.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if ((await spaceRole(env, u, row)) !== 'owner') return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  const email = normEmail(b.email); if (!email) return json({ ok: false, error: 'bad_email' }, 400);
  if (b.action === 'remove') {
    await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role IN ('manager', 'secretary')").bind(row.id, email).run();
    for (const t of ['class_teachers', 'subject_teachers', 'applications']) await env.DB.prepare(`DELETE FROM ${t} WHERE listing_id = ? AND email = ?`).bind(row.id, email).run(); return json({ ok: true });
  }
  if (b.action === 'approve' || b.action === 'reject') {   // someone who asked to join as a teacher
    const p = await env.DB.prepare("SELECT 1 AS x FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'manager' AND status = 'pending'").bind(row.id, email).first(); if (!p) return json({ ok: false, error: 'not_found' }, 404);
    await env.DB.prepare('UPDATE listing_members SET status = ? WHERE listing_id = ? AND email = ?').bind(b.action === 'approve' ? 'active' : 'rejected', row.id, email).run();
    if (b.action === 'reject') await env.DB.prepare('DELETE FROM applications WHERE listing_id = ? AND email = ?').bind(row.id, email).run();
    if (b.action === 'reject') return json({ ok: true });
    // accepted: straight into the classes they applied for, so the school has nothing left to set up
    const [ar, cr, sr] = await env.DB.batch([env.DB.prepare("SELECT data FROM applications WHERE listing_id = ? AND email = ? AND role = 'teacher'").bind(row.id, email), env.DB.prepare('SELECT key, name, parent FROM classes WHERE listing_id = ?').bind(row.id), env.DB.prepare('SELECT class_key, name FROM class_subjects WHERE listing_id = ?').bind(row.id)]);
    let app = null; try { app = JSON.parse(ar.results[0].data); } catch (e) {}
    const plan = teacherPlan(app, cr.results || [], sr.results || []); const put = [];
    for (const p of plan) if (p.subjects.length) p.subjects.forEach((s) => put.push(env.DB.prepare('INSERT OR IGNORE INTO subject_teachers (listing_id, class_key, subject, email) VALUES (?, ?, ?, ?)').bind(row.id, p.key, s, email))); else put.push(env.DB.prepare('INSERT OR IGNORE INTO class_teachers (listing_id, class_key, email) VALUES (?, ?, ?)').bind(row.id, p.key, email));
    if (put.length) await env.DB.batch(put); const where = plan.map((p) => p.name + (p.subjects.length ? ` (${p.subjects.join(', ')})` : '')).join(', ');
    await sendMail(env, email, `You are now a teacher of ${row.name}`, `Hello,\n\n${row.name} accepted your request to teach there.${where ? ` Your classes: ${where}.` : ''} Open pyinnyar.app, log in with this email (${email}) and tap Learning.`);
    return json({ ok: true, classes: where });
  }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  if (email === row.owner_email || email === String(u.email).toLowerCase()) return json({ ok: false, error: 'is_owner' }, 400);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ?').bind(row.id).first()).n; if (n >= 600) return json({ ok: false, error: 'too_many' }, 400);
  const key = 'member:' + u.id; if (await rateLimited(env, key, 60, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const had = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).first();
  if (had && had.role === 'student') return json({ ok: false, error: 'already_other_role' }, 409);
  const role = b.role === 'secretary' ? 'secretary' : 'manager';   // stored value: secretary = Manager, manager = Teacher
  if (had && (had.role !== role || had.status !== 'active')) { await env.DB.prepare("UPDATE listing_members SET role = ?, status = 'active' WHERE listing_id = ? AND email = ?").bind(role, row.id, email).run(); }
  if (!had) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, ?, 'active', '')").bind(row.id, email, String(u.email).toLowerCase(), Date.now(), role).run();
  if (!had || had.role !== role) {
    if (role === 'secretary') await sendMail(env, email, `You are now a manager of ${row.name}`, `Hello,\n\n${u.name} made you a manager of "${row.name}" on Pyin Nyar. Managers run the school day to day: students, announcements, the calendar, the school's public page and its pictures, comments and messages.\n\nOpen pyinnyar.app, go to Profile, log in with this email (${email}), then tap Learning.`);
    else await sendMail(env, email, `You were added as a teacher of ${row.name}`, `Hello,\n\n${u.name} added you as a teacher of "${row.name}" on Pyin Nyar. The school will choose which classes you run. Teachers can post announcements and events to their own classes and manage the students in them.\n\nOpen pyinnyar.app, go to Profile, log in with this email (${email}), then tap Learning.`);
  }
  return json({ ok: true });
}
