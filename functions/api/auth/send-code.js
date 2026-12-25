import { json, readJson, normEmail, validProfile, sha256, randomCode, rateLimited, noteEvent, sendCodeEmail, sameOrigin, isChildMail, CODE_TTL_MS } from '../../../src/lib.js';

// POST { email, mode: 'signup'|'login', profile? }  ->  { ok:true } | { ok:false, error }
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const body = await readJson(request); if (!body) return json({ ok: false, error: 'bad_request' }, 400);
  const email = normEmail(body.email); const mode = body.mode === 'login' ? 'login' : body.mode === 'signup' ? 'signup' : null;
  if (!email || !mode || isChildMail(email)) return json({ ok: false, error: 'bad_email' }, 400);
  let payload = null;
  if (mode === 'signup') {
    const p = validProfile(body.profile, true); if (!p) return json({ ok: false, error: 'bad_profile' }, 400);
    if (!p.username) return json({ ok: false, error: 'bad_username' }, 400);
    const taken = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(p.username).first();
    if (taken) return json({ ok: false, error: 'username_taken' }, 409);
    payload = JSON.stringify(p);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipKey = 'ip:' + (await sha256(ip)).slice(0, 24); const emailKey = 'email:' + (await sha256(email)).slice(0, 24);
  if (await rateLimited(env, emailKey, 5, 3600 * 1000) || await rateLimited(env, ipKey, 60, 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429);

  await noteEvent(env, ipKey);   // also when the email is unknown, so nobody can test long lists of addresses
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (mode === 'signup' && existing) return json({ ok: false, error: 'exists' }, 409);
  if (mode === 'login' && !existing) return json({ ok: false, error: 'no_account' }, 404);

  await noteEvent(env, emailKey);
  const code = randomCode(); const now = Date.now();
  // one live code per email+purpose: invalidate older ones
  await env.DB.prepare('UPDATE email_codes SET used_at = ? WHERE email = ? AND purpose = ? AND used_at IS NULL').bind(now, email, mode).run();
  await env.DB.prepare('INSERT INTO email_codes (email, purpose, code_hash, payload, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(email, mode, await sha256(`${env.CODE_PEPPER || ''}:${email}:${code}`), payload, now + CODE_TTL_MS, now).run();
  const sent = await sendCodeEmail(env, email, code, mode);
  if (!sent) return json({ ok: false, error: 'mail_failed' }, 502);
  return json({ ok: true });
}
