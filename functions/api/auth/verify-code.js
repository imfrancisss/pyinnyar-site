import { json, readJson, normEmail, sha256, safeEqual, randomToken, sessionCookie, userView, sameOrigin, MAX_ATTEMPTS, SESSION_TTL_MS, isAdmin } from '../../../src/lib.js';

// POST { email, code, mode } -> { ok:true, user } and sets the session cookie
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const body = await readJson(request); if (!body) return json({ ok: false, error: 'bad_request' }, 400);
  const email = normEmail(body.email); const mode = body.mode === 'login' ? 'login' : 'signup'; const code = String(body.code || '');
  if (!email || !/^\d{6}$/.test(code)) return json({ ok: false, error: 'bad_code' }, 400);
  const now = Date.now();
  const row = await env.DB.prepare('SELECT * FROM email_codes WHERE email = ? AND purpose = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1').bind(email, mode, now).first();
  if (!row) return json({ ok: false, error: 'bad_code' }, 400);
  // count this guess first, in one step: many guesses sent at the same moment cannot get past the limit
  if (!(await env.DB.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ? RETURNING id').bind(row.id, MAX_ATTEMPTS).first())) return json({ ok: false, error: 'bad_code' }, 400);
  const given = await sha256(`${env.CODE_PEPPER || ''}:${email}:${code}`);
  if (!safeEqual(given, row.code_hash)) return json({ ok: false, error: 'bad_code' }, 400);
  if (!(await env.DB.prepare('UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL RETURNING id').bind(now, row.id).first())) return json({ ok: false, error: 'bad_code' }, 400);   // a code works once

  let user;
  if (mode === 'signup') {
    const p = JSON.parse(row.payload || 'null'); if (!p) return json({ ok: false, error: 'bad_request' }, 400);
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare("INSERT INTO users (id, email, role, name, phone, username, birthday, username_changed_at, occupation, occupation_other, study_level, qualification, goal, city, id_status, email_verified_at, created_at) VALUES (?, ?, 'student', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', ?, ?)")
        .bind(id, email, p.name, p.phone, p.username || '', p.birthday || '', p.username ? now : 0, p.occupation, p.occupationOther, p.studyLevel, p.qualification, p.goal, p.city || '', now, now).run();
    } catch (e) { const taken = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(p.username || '').first(); return json({ ok: false, error: taken ? 'username_taken' : 'exists' }, 409); }
    user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  } else {
    user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (!user) return json({ ok: false, error: 'no_account' }, 404);
  }
  const token = randomToken();
  await env.DB.batch([env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), user.id, now + SESSION_TTL_MS, now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now), env.DB.prepare('DELETE FROM email_codes WHERE expires_at < ?').bind(now - 24 * 3600 * 1000)]);   // old sign-ins and codes are not kept
  return json({ ok: true, user: userView(user), isAdmin: isAdmin(env, user) }, 200, { 'Set-Cookie': sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) });
}
