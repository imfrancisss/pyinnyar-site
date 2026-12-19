// Shared helpers for the Pyinnyar API (Cloudflare Pages Functions + D1).
export const CODE_TTL_MS = 10 * 60 * 1000;      // a code works for 10 minutes
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
export const MAX_ATTEMPTS = 5;
export const COOKIE = 'pyinnyar_session';
const GRADES = ['kg', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}
export async function readJson(request) {
  try { const t = await request.text(); if (t.length > 20000) return null; return JSON.parse(t); } catch (e) { return null; }
}
export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function safeEqual(a, b) {
  if (a.length !== b.length) return false; let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function randomCode() {
  // uniform 6 digits using rejection sampling
  const max = Math.floor(0x100000000 / 1000000) * 1000000;
  const a = new Uint32Array(1);
  do { crypto.getRandomValues(a); } while (a[0] >= max);
  return String(a[0] % 1000000).padStart(6, '0');
}
export function randomToken() {
  const a = new Uint8Array(32); crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function normEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}
export function validProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const role = p.role === 'teacher' ? 'teacher' : p.role === 'student' ? 'student' : null;
  const name = String(p.name || '').trim();
  const phone = String(p.phone || '').trim();
  if (!role || name.length < 1 || name.length > 120) return null;
  if (phone.replace(/\D/g, '').length < 7 || phone.length > 30) return null;
  const grades = Array.isArray(p.grades) ? p.grades.filter((g) => GRADES.includes(g)) : [];
  const learnOther = String(p.learnOther || '').trim().slice(0, 200);
  if (role === 'teacher' && !grades.length && !learnOther) return null;
  return { role, name, phone, grades, learnOther, goal: String(p.goal || '').trim().slice(0, 500), idAdded: p.idAdded === true };
}
export function userView(row) {
  return { role: row.role, name: row.name, phone: row.phone, email: row.email, emailVerified: !!row.email_verified_at,
    grades: JSON.parse(row.grades || '[]'), learnOther: row.learn_other || '', goal: row.goal || '', idAdded: row.id_status !== 'none', idStatus: row.id_status };
}
export function getCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
export function sessionCookie(token, maxAgeSec) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=Lax`;
}
export async function userFromSession(request, env) {
  const tok = getCookie(request, COOKIE); if (!/^[a-f0-9]{64}$/.test(tok)) return null;
  const row = await env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256(tok), Date.now()).first();
  return row || null;
}
export async function rateLimited(env, key, limit, windowMs) {
  const since = Date.now() - windowMs;
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM rate_events WHERE key = ? AND created_at > ?').bind(key, since).first();
  return (r ? r.n : 0) >= limit;
}
export async function noteEvent(env, key) {
  await env.DB.prepare('INSERT INTO rate_events (key, created_at) VALUES (?, ?)').bind(key, Date.now()).run();
  await env.DB.prepare('DELETE FROM rate_events WHERE created_at < ?').bind(Date.now() - 24 * 3600 * 1000).run();
}
// Same-site check for POSTs: browsers send Origin on cross-site requests.
export function sameOrigin(request) {
  const o = request.headers.get('Origin'); if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch (e) { return false; }
}

// ---- email (Brevo transactional API). MAIL_MODE=log prints the code instead (local testing only).
export async function sendCodeEmail(env, to, code, purpose) {
  const subject = 'Your Pyinnyar code: ' + code;
  const text = `Your Pyinnyar verification code is ${code}\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this email.\n\nပညာ · Pyinnyar by Victoria`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:16px"><h2 style="color:#0B3D20;margin:0 0 8px">Pyinnyar</h2><p>Your verification code is</p><p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#167A3C;margin:8px 0">${code}</p><p style="color:#555">It works for 10 minutes. If you did not ask for it, you can ignore this email.</p><p style="color:#888;font-size:12px">ပညာ · Pyinnyar by Victoria</p></div>`;
  if (env.MAIL_MODE === 'log') { console.log(`[mail:log] to=${to} purpose=${purpose} code=${code}`); return true; }
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: env.MAIL_FROM_NAME || 'Pyinnyar', email: env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text, htmlContent: html })
    });
    return r.ok;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------- advertising
export const PLACEMENTS = ['banner', 'sponsored_school', 'sponsored_class'];
export const AD_STATUSES = ['pending', 'active', 'paused', 'rejected', 'ended'];

// Admins are the emails listed (comma separated) in the ADMIN_EMAILS secret.
export function isAdmin(env, user) {
  const list = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  return !!user && list.includes(String(user.email).toLowerCase());
}
// Only plain http(s) links to a real-looking host are accepted (no javascript:, data:, etc.)
export function httpUrl(v, max = 500) {
  const s = String(v || '').trim(); if (!s || s.length > max) return null;
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !u.username && !u.password ? u.toString() : null; } catch (e) { return null; }
}
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
export function validAd(b) {
  if (!b || typeof b !== 'object') return { error: 'bad_request' };
  const email = normEmail(b.email); const link = httpUrl(b.link);
  const imageRaw = clean(b.imageUrl, 500); const image = imageRaw ? httpUrl(imageRaw) : '';
  const ad = {
    placement: PLACEMENTS.includes(b.placement) ? b.placement : null,
    business: clean(b.business, 120), contactName: clean(b.contactName, 120), phone: clean(b.phone, 30), email,
    title: clean(b.title, 60), body: clean(b.body, 160), buttonText: clean(b.buttonText, 24) || 'Learn more',
    link, imageUrl: image, city: clean(b.city, 60), note: clean(b.note, 500)
  };
  if (!ad.placement) return { error: 'bad_placement' };
  if (!ad.business || !ad.contactName) return { error: 'bad_contact' };
  if (ad.phone.replace(/\D/g, '').length < 7) return { error: 'bad_phone' };
  if (!ad.email) return { error: 'bad_email' };
  if (!ad.title || !ad.body) return { error: 'bad_text' };
  if (!ad.link) return { error: 'bad_link' };
  if (imageRaw && !image) return { error: 'bad_image' };
  return { ad };
}
export function adView(r) {
  return { id: r.id, placement: r.placement, business: r.business, title: r.title, body: r.body, buttonText: r.button_text, imageUrl: r.image_url || '', go: '/api/ads/go?id=' + r.id };
}
export function adAdminView(r) {
  return { id: r.id, status: r.status, placement: r.placement, business: r.business, contactName: r.contact_name, phone: r.contact_phone, email: r.contact_email,
    title: r.title, body: r.body, buttonText: r.button_text, link: r.link_url, imageUrl: r.image_url || '', city: r.city || '', note: r.note || '',
    startsAt: r.starts_at, endsAt: r.ends_at, impressions: r.impressions, clicks: r.clicks, createdAt: r.created_at };
}
export const AD_ID = /^[a-f0-9-]{36}$/;
// Generic plain-text email (Brevo). MAIL_MODE=log prints instead (local tests only).
export async function sendMail(env, to, subject, text) {
  if (env.MAIL_MODE === 'log') { console.log(`[mail:log] to=${to} subject=${subject}`); return true; }
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: env.MAIL_FROM_NAME || 'Pyinnyar', email: env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }) });
    return r.ok;
  } catch (e) { return false; }
}
