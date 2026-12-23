import { json, readJson, userFromSession, normEmail, sha256, randomCode, rateLimited, noteEvent, sendCodeEmail, sameOrigin, isAdmin, CODE_TTL_MS } from '../../../src/lib.js';

// POST { email } -> sends a 6-digit verification code to the signed-in user's new email address.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const body = await readJson(request); if (!body) return json({ ok: false, error: 'bad_request' }, 400);
  const newEmail = normEmail(body.email);
  if (!newEmail) return json({ ok: false, error: 'bad_email' }, 400);
  if (newEmail === String(u.email || '').toLowerCase()) return json({ ok: false, error: 'same_email' }, 400);
  if (isAdmin(env, u) && !isAdmin(env, { ...u, email: newEmail })) return json({ ok: false, error: 'admin_email' }, 409);   // admin rights are tied to a list of addresses; add the new one there first

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipKey = 'ec_ip:' + (await sha256(ip)).slice(0, 24);
  const userKey = 'ec_u:' + String(u.id).slice(0, 24);
  const emailKey = 'ec_e:' + (await sha256(newEmail)).slice(0, 24);
  if (await rateLimited(env, userKey, 5, 3600 * 1000) || await rateLimited(env, emailKey, 5, 3600 * 1000) || await rateLimited(env, ipKey, 20, 3600 * 1000)) {
    return json({ ok: false, error: 'rate_limited' }, 429);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(newEmail).first();
  if (existing) return json({ ok: false, error: 'exists' }, 409);

  await noteEvent(env, userKey);
  await noteEvent(env, emailKey);
  await noteEvent(env, ipKey);

  const code = randomCode();
  const now = Date.now();
  await env.DB.prepare('UPDATE email_change_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL').bind(now, u.id).run();
  await env.DB.prepare('INSERT INTO email_change_codes (user_id, new_email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(u.id, newEmail, await sha256(`${env.CODE_PEPPER || ''}:${u.id}:${newEmail}:${code}`), now + CODE_TTL_MS, now).run();

  const sent = await sendCodeEmail(env, newEmail, code, 'email-change');
  if (!sent) return json({ ok: false, error: 'mail_failed' }, 502);
  return json({ ok: true });
}
