import { json, readJson, userFromSession, normEmail, sha256, safeEqual, userView, isAdmin, sameOrigin, MAX_ATTEMPTS } from '../../../src/lib.js';

// POST { email, code } -> verifies the 6-digit code and updates the signed-in user's email address.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const body = await readJson(request); if (!body) return json({ ok: false, error: 'bad_request' }, 400);
  const newEmail = normEmail(body.email);
  const code = String(body.code || '').trim();
  if (!newEmail || !/^\d{6}$/.test(code)) return json({ ok: false, error: 'bad_code' }, 400);

  const now = Date.now();
  const row = await env.DB.prepare(
    'SELECT * FROM email_change_codes WHERE user_id = ? AND new_email = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1'
  ).bind(u.id, newEmail, now).first();
  if (!row || row.attempts >= MAX_ATTEMPTS) return json({ ok: false, error: 'bad_code' }, 400);

  const given = await sha256(`${env.CODE_PEPPER || ''}:${u.id}:${newEmail}:${code}`);
  if (!safeEqual(given, row.code_hash)) {
    await env.DB.prepare('UPDATE email_change_codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
    return json({ ok: false, error: 'bad_code' }, 400);
  }

  await env.DB.prepare('UPDATE email_change_codes SET used_at = ? WHERE id = ?').bind(now, row.id).run();
  try {
    await env.DB.prepare('UPDATE users SET email = ?, email_verified_at = ? WHERE id = ?').bind(newEmail, now, u.id).run();
  } catch (e) {
    return json({ ok: false, error: 'exists' }, 409);
  }

  const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first();
  return json({ ok: true, user: userView(updated), isAdmin: isAdmin(env, updated) });
}
