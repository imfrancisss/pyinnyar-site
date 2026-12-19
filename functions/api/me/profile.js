import { json, readJson, userFromSession, userView, validProfile, validUsername, sameOrigin } from '../../../src/lib.js';
// POST { name, phone, username?, city?, role?, grades, subjects, learnOther, goal } -> updates the signed-in person's own profile.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 20000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const role = b.role === 'teacher' || b.role === 'student' ? b.role : u.role;
  const p = validProfile({ ...b, role, phone: b.phone }); if (!p) return json({ ok: false, error: 'bad_profile' }, 400);
  const username = b.username === undefined ? (u.username || '') : validUsername(b.username);
  if (username === null) return json({ ok: false, error: 'bad_username' }, 400);
  if (username) {
    const taken = await env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ?').bind(username, u.id).first();
    if (taken) return json({ ok: false, error: 'username_taken' }, 409);
  }
  const city = b.city === undefined ? (u.city || '') : String(b.city || '').trim().slice(0, 60);
  await env.DB.prepare('UPDATE users SET role = ?, username = ?, city = ?, name = ?, phone = ?, grades = ?, subjects = ?, learn_other = ?, goal = ? WHERE id = ?')
    .bind(p.role, username, city, p.name, p.phone, JSON.stringify(p.grades), JSON.stringify(p.subjects), p.learnOther, p.goal, u.id).run();
  return json({ ok: true, user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
