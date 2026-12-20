import { json, readJson, userFromSession, spaceRole, sameOrigin, normEmail, rateLimited, noteEvent, sendMail, validClass, AD_ID } from '../../../src/lib.js';
// POST { id, action: add|remove|approve, email, role?: manager|student, grade? }
//  owner: adds or removes teachers (managers) and students.  A teacher (manager): adds, approves or removes students only.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const mine = await spaceRole(env, u, row); if (!mine) return json({ ok: false, error: 'forbidden' }, 403);
  if (row.status !== 'approved') return json({ ok: false, error: 'not_approved' }, 409);
  const email = normEmail(b.email); if (!email) return json({ ok: false, error: 'bad_email' }, 400);
  const role = b.role === 'student' ? 'student' : 'manager';
  if (role === 'manager' && mine !== 'owner') return json({ ok: false, error: 'forbidden' }, 403);
  if (b.action === 'remove') {
    if (role === 'student') await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, email).run();
    else await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'manager'").bind(row.id, email).run();
    return json({ ok: true });
  }
  if (b.action === 'approve') {
    await env.DB.prepare("UPDATE listing_members SET status = 'active' WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, email).run(); return json({ ok: true });
  }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  if (email === row.owner_email || email === String(u.email).toLowerCase()) return json({ ok: false, error: 'is_owner' }, 400);
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ?').bind(row.id).first()).n; if (n >= 400) return json({ ok: false, error: 'too_many' }, 400);
  const key = 'member:' + u.id; if (await rateLimited(env, key, 60, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const had = await env.DB.prepare('SELECT role FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).first();
  if (had && had.role !== role) return json({ ok: false, error: 'already_other_role' }, 409);
  if (!had) {
    await env.DB.prepare('INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(row.id, email, String(u.email).toLowerCase(), Date.now(), role, 'active', role === 'student' ? validClass(b.grade) : '').run();
    await sendMail(env, email, role === 'student' ? `You joined ${row.name} on Pyinnyar` : `You were added as a teacher of ${row.name}`,
      `Hello,\n\n${u.name} added you ${role === 'student' ? 'as a student of' : 'as a teacher (manager) of'} "${row.name}" on Pyinnyar.\n\nOpen pyinnyar.app, sign in with this email (${email}) and tap School to see announcements, the calendar and messages.`);
  } else if (role === 'student') {
    await env.DB.prepare("UPDATE listing_members SET status = 'active', grade = ? WHERE listing_id = ? AND email = ? AND role = 'student'").bind(validClass(b.grade), row.id, email).run();
  }
  return json({ ok: true });
}
