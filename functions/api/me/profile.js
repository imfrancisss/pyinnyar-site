import { json, readJson, userFromSession, userView, validProfile, sameOrigin } from '../../../src/lib.js';
// POST { name, phone, grades, subjects, learnOther, goal } -> updates the signed-in person's own profile.
// The role and the email cannot be changed here (the email is how they sign in).
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 20000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const p = validProfile({ ...b, role: u.role, phone: b.phone }); if (!p) return json({ ok: false, error: 'bad_profile' }, 400);
  await env.DB.prepare('UPDATE users SET name = ?, phone = ?, grades = ?, subjects = ?, learn_other = ?, goal = ? WHERE id = ?')
    .bind(p.name, p.phone, JSON.stringify(p.grades), JSON.stringify(p.subjects), p.learnOther, p.goal, u.id).run();
  return json({ ok: true, user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
