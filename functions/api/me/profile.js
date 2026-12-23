import { json, readJson, userFromSession, userView, validProfile, validUsername, validBirthday, sameOrigin, cleanText, publicFlags, USERNAME_COOLDOWN_MS } from '../../../src/lib.js';
// POST { name, phone, username?, city?, birthday?, occupation?, occupationOther?, studyLevel?, qualification?, goal?, about?, interests?, address?, show? } -> updates the signed-in person's own profile.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 20000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const p = validProfile({ occupation: u.occupation, occupationOther: u.occupation_other, studyLevel: u.study_level, qualification: u.qualification, goal: u.goal, birthday: u.birthday, ...b }); if (!p) return json({ ok: false, error: 'bad_profile' }, 400);
  const username = b.username === undefined ? (u.username || '') : validUsername(b.username);
  if (username === null) return json({ ok: false, error: 'bad_username' }, 400);
  let changedAt = u.username_changed_at || 0;
  if (username !== (u.username || '')) {
    if (!username) return json({ ok: false, error: 'bad_username' }, 400);
    // The first username is free; after that it can be changed once every 30 days.
    if (u.username && changedAt && Date.now() - changedAt < USERNAME_COOLDOWN_MS) return json({ ok: false, error: 'username_cooldown', nextAt: changedAt + USERNAME_COOLDOWN_MS }, 429);
    const taken = await env.DB.prepare('SELECT id FROM users WHERE username = ? AND id != ?').bind(username, u.id).first();
    if (taken) return json({ ok: false, error: 'username_taken' }, 409);
    changedAt = Date.now();
  }
  const birthday = b.birthday === undefined ? (u.birthday || '') : validBirthday(b.birthday);
  if (birthday === null) return json({ ok: false, error: 'bad_birthday' }, 400);
  const city = b.city === undefined ? (u.city || '') : String(b.city || '').trim().slice(0, 60);
  const keep = (k, n) => b[k] === undefined ? (u[k] || '') : cleanText(b[k], n);
  const show = publicFlags(u); if (b.show && typeof b.show === 'object') for (const k of Object.keys(show)) if (typeof b.show[k] === 'boolean') show[k] = b.show[k];
  const interests = keep('interests', 300).split(/[,၊\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 15).join(', ');
  await env.DB.prepare('UPDATE users SET about = ?, interests = ?, address = ?, profile_public = ?, username = ?, username_changed_at = ?, phone_public = ?, birthday = ?, city = ?, name = ?, phone = ?, occupation = ?, occupation_other = ?, study_level = ?, qualification = ?, goal = ? WHERE id = ?')
    .bind(keep('about', 600), interests, keep('address', 200), JSON.stringify(show), username, changedAt, (b.phonePublic === undefined ? (u.phone_public ? 1 : 0) : (b.phonePublic === true ? 1 : 0)), birthday, city, p.name, p.phone, p.occupation, p.occupationOther, p.studyLevel, p.qualification, p.goal, u.id).run();
  return json({ ok: true, user: userView(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first()) });
}
