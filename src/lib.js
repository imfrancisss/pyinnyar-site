// Shared helpers for the Pyinnyar API (Cloudflare Pages Functions + D1).
export const CODE_TTL_MS = 10 * 60 * 1000;      // a code works for 10 minutes
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
export const MAX_ATTEMPTS = 5;
export const COOKIE = 'pyinnyar_session';

export function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}
export async function readJson(request, max = 20000) {
  try { const t = await request.text(); if (t.length > max) return null; return JSON.parse(t); } catch (e) { return null; }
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
export const USERNAME_COOLDOWN_MS = 30 * 24 * 3600 * 1000;
export function validBirthday(v) {
  const t = String(v == null ? '' : v).trim(); if (!t) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  if (+m[1] < 1920 || d.getTime() > Date.now()) return null;
  return t;
}
export const OCCUPATIONS = ['student', 'teacher', 'guardian', 'business', 'office', 'government', 'engineer', 'health', 'freelance', 'other'];
export const STUDY_LEVELS = ['preschool', 'primary', 'middle', 'high', 'college', 'university'];
// One kind of account for everyone. `signup` also asks for the birth date and the occupation; older accounts may still miss them.
export function validProfile(p, signup = false) {
  if (!p || typeof p !== 'object') return null;
  const name = cleanText(p.name, 121); const phone = cleanText(p.phone, 31);
  if (!name || name.length > 120) return null;
  if (phone.replace(/\D/g, '').length < 7 || phone.length > 30) return null;
  const occupation = OCCUPATIONS.includes(p.occupation) ? p.occupation : ''; const studyLevel = occupation === 'student' && STUDY_LEVELS.includes(p.studyLevel) ? p.studyLevel : '';
  const birthday = validBirthday(p.birthday); if (birthday === null) return null;
  if (signup && (!birthday || !cleanText(p.city, 60) || !occupation || (occupation === 'student' && !studyLevel))) return null;
  const un = validUsername(p.username); if (un === null) return null;
  return { name, phone, username: un, birthday, occupation, occupationOther: occupation === 'other' ? cleanText(p.occupationOther, 60) : '', studyLevel, qualification: cleanText(p.qualification, 160), goal: cleanText(p.goal, 500), city: cleanText(p.city, 60) };
}
// What a person shows on the public profile. Address and certificates start hidden; an address is never public for anyone under 18.
export const PUBLIC_DEFAULTS = { about: true, interests: true, qualification: true, goal: true, address: false, certificates: false };
export function publicFlags(row) {
  let v = {}; try { v = JSON.parse(row.profile_public || '{}') || {}; } catch (e) {}
  const out = {}; for (const k of Object.keys(PUBLIC_DEFAULTS)) out[k] = typeof v[k] === 'boolean' ? v[k] : PUBLIC_DEFAULTS[k];
  return out;
}
export function validUsername(v) {
  const u = String(v || '').trim().toLowerCase().replace(/^@+/, '');
  if (!u) return '';
  return /^[a-z0-9_]{3,24}$/.test(u) ? u : null;
}
export function userView(row) {
  return { id: row.id, username: row.username || '', birthday: row.birthday || '', phonePublic: !!row.phone_public, usernameNextAt: row.username && row.username_changed_at ? row.username_changed_at + USERNAME_COOLDOWN_MS : 0, city: row.city || '', name: row.name, phone: row.phone, email: row.email, emailVerified: !!row.email_verified_at,
    occupation: row.occupation || '', occupationOther: row.occupation_other || '', studyLevel: row.study_level || '', qualification: row.qualification || '', goal: row.goal || '', about: row.about || '', interests: row.interests || '', address: row.address || '', show: publicFlags(row), idAdded: row.id_status !== 'none', idStatus: row.id_status, idNote: row.id_note || '', avatar: row.avatar || '' };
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
  const subject = 'Pyin Nyar ကုဒ် / Your Pyin Nyar code: ' + code;
  const text = `သင်၏ Pyin Nyar အတည်ပြုကုဒ်မှာ ${code} ဖြစ်ပါသည်။\n\nဤကုဒ်သည် ၁၀ မိနစ်အတွင်း အသုံးပြုနိုင်ပါသည်။ သင်တောင်းဆိုထားခြင်း မဟုတ်ပါက ဤအီးမေးလ်ကို လျစ်လျူရှုနိုင်ပါသည်။\n\n---\n\nYour Pyin Nyar verification code is ${code}\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this email.\n\nပညာ · Pyin Nyar by VICTORIA'S EMPEROR CO., LTD`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:440px;margin:auto;padding:16px"><h2 style="color:#0B3D20;margin:0 0 8px">Pyin Nyar ပညာ</h2><p style="margin:6px 0">သင်၏ အတည်ပြုကုဒ်မှာ</p><p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#167A3C;margin:8px 0">${code}</p><p style="color:#555;margin:6px 0 14px">ဤကုဒ်သည် ၁၀ မိနစ်အတွင်း အသုံးပြုနိုင်ပါသည်။ သင်တောင်းဆိုထားခြင်း မဟုတ်ပါက ဤအီးမေးလ်ကို လျစ်လျူရှုနိုင်ပါသည်။</p><hr style="border:0;border-top:1px solid #E3EFE7;margin:14px 0"><p style="margin:6px 0">Your Pyin Nyar verification code is</p><p style="font-size:24px;letter-spacing:6px;font-weight:700;color:#167A3C;margin:6px 0">${code}</p><p style="color:#555;margin:6px 0">It works for 10 minutes. If you did not ask for it, you can ignore this email.</p><p style="color:#888;font-size:12px;margin-top:14px">ပညာ · Pyin Nyar by VICTORIA'S EMPEROR CO., LTD</p></div>`;
  if (env.MAIL_MODE === 'log') { console.log(`[mail:log] to=${to} purpose=${purpose} code=${code}`); return true; }
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: env.MAIL_FROM_NAME || 'Pyin Nyar', email: env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text, htmlContent: html })
    });
    return r.ok;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------- advertising
export const PLACEMENTS = ['banner', 'sponsored_school', 'sponsored_class'];
export const AD_STATUSES = ['pending', 'active', 'paused', 'rejected', 'ended'];

// Admins are the emails listed (comma separated) in the ADMIN_EMAILS secret.
// May post and manage Library books: admins, plus the addresses in the secret LIBRARY_EMAILS. This gives nothing else.
export function isLibrarian(env, user) {
  return isAdmin(env, user) || !!(user && user.email && String((env && env.LIBRARY_EMAILS) || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).includes(String(user.email).toLowerCase()));
}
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
  if (String(to).endsWith('.invalid')) return false;   // a child's profile has no mailbox
  if (env.MAIL_MODE === 'log') { console.log(`[mail:log] to=${to} subject=${subject}`); return true; }
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: env.MAIL_FROM_NAME || 'Pyin Nyar', email: env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }) });
    return r.ok;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------- schools & tuition listings
export const LISTING_KINDS = ['school', 'tuition'];
const SCHOOL_TYPES = ['public', 'private', 'intl'];
const LEVELS = ['preschool', 'kg', 'primary', 'middle', 'high'];
// one list for both schools and tuition (the old short keys stay valid)
const CATS = ['general', 'english', 'maths', 'science', 'myanmar', 'social', 'geography', 'history', 'chinese', 'japanese', 'korean', 'thai', 'french', 'computer', 'coding', 'music', 'violin', 'guitar', 'piano', 'drums', 'art', 'dance', 'football', 'basketball', 'badminton', 'swimming', 'chess', 'ielts', 'toefl', 'sat', 'ged', 'igcse', 'alevel', 'skills', 'arts', 'sports', 'exam', 'language'];
const SCHOOL_CATS = CATS;
const SUBJECTS = CATS;
const MODES = ['person', 'online', 'both'];
const ALL_ROLES = ['owner', 'principal', 'staff', 'teacher', 'manager'];
const pickList = (v, allowed) => (Array.isArray(v) ? [...new Set(v.filter((x) => allowed.includes(x)))] : []);
export function validListing(b) {
  if (!b || typeof b !== 'object') return { error: 'bad_request' };
  const kind = LISTING_KINDS.includes(b.kind) ? b.kind : null; if (!kind) return { error: 'bad_kind' };
  const name = clean(b.name, 120), city = clean(b.city, 80), address = clean(b.address, 200), phone = clean(b.phone, 30);
  const ownerName = clean(b.ownerName, 80), ownerEmail = normEmail(b.ownerEmail);
  const link = clean(b.link, 500) ? httpUrl(b.link) : ''; const emailRaw = clean(b.email, 254); const email = emailRaw ? normEmail(emailRaw) : '';
  const role = ALL_ROLES.includes(b.role) ? b.role : 'owner';
  if (!ownerName) return { error: 'bad_owner_name' };
  if (!ownerEmail) return { error: 'bad_owner_email' };
  if (!name) return { error: 'bad_name' };
  if (!city) return { error: 'bad_city' };
  if (phone.replace(/\D/g, '').length < 7) return { error: 'bad_phone' };
  if (link === null) return { error: 'bad_link' };
  if (emailRaw && !email) return { error: 'bad_email' };
  const d = { about: clean(b.about, 800), fees: clean(b.fees, 200), other: clean(b.other, 100) };
  if (kind === 'school') {
    d.type = SCHOOL_TYPES.includes(b.type) ? b.type : null; d.levels = pickList(b.levels, LEVELS); d.categories = pickList(b.categories, SCHOOL_CATS);
    if (!d.type) return { error: 'bad_type' }; if (!d.levels.length) return { error: 'bad_levels' };
    if (!address) return { error: 'bad_address' };
  } else {
    d.mode = MODES.includes(b.mode) ? b.mode : null; d.subjects = pickList(b.subjects, SUBJECTS);
    d.grades = Array.isArray(b.grades) ? [...new Set(b.grades.filter((g) => ['kg', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(g)))] : [];
    d.schedule = clean(b.schedule, 200); d.teachers = clean(b.teachers, 200);
    if (!d.mode) return { error: 'bad_mode' }; if (!d.subjects.length && !d.other) return { error: 'bad_subjects' }; if (!d.grades.length) return { error: 'bad_grades' };
    if (d.mode !== 'online' && !address) return { error: 'bad_address' };
  }
  return { listing: { kind, name, city, address, phone, email: email || '', link: link || '', role, details: d, ownerName, ownerEmail } };
}
// photos: up to 10 pictures (data URLs) or an error
export function validPhotos(v) {
  if (v == null) return { photos: [] };
  if (!Array.isArray(v) || v.length > 10) return { error: 'bad_photos' };
  const out = []; let total = 0; for (const x of v) { const img = dataImage(x, 1400000); if (!img) return { error: 'bad_photos' }; total += img.length; out.push(img); }
  if (total > 9000000) return { error: 'bad_photos' };
  return { photos: out };
}
// Automatic checks run when a school or tuition is sent in. They do not decide anything by themselves:
// they tell the admin which ones look safe (ready), and with AUTO_APPROVE=on a ready one is published straight away.
export async function verifyListing(env, l, photoCount, user, ignoreId) {
  const d = l.details || {}; const digits = String(l.phone || '').replace(/\D/g, '');
  const c = {};
  c.ownerVerified = !!(user && user.email_verified_at && String(user.email || '').toLowerCase() === l.ownerEmail);
  c.ownerTeacher = c.ownerVerified;   // any verified account may own a school
  c.phoneOk = /^(959|09|9)\d{7,10}$/.test(digits) || /^0[1-8]\d{5,9}$/.test(digits);
  c.addressOk = !!l.address || d.mode === 'online';
  c.aboutOk = String(d.about || '').length >= 20;
  c.hasPhotos = photoCount > 0;
  c.linkOk = null;
  if (l.link) {
    try {
      const host = new URL(l.link).hostname.toLowerCase();
      const r = await fetch(l.link, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(3500), headers: { 'User-Agent': 'PyinnyarCheck/1.0' } });
      c.linkOk = r.status < 400 || (/(^|\.)facebook\.com$/.test(host) && r.status < 500);
    } catch (e) { c.linkOk = false; }
  }
  try {
    const dup = await env.DB.prepare("SELECT id FROM listings WHERE lower(name) = ? AND lower(city) = ? AND status != 'rejected' AND id != ? LIMIT 1").bind(l.name.toLowerCase(), l.city.toLowerCase(), ignoreId || '').first();
    c.duplicate = !!dup;
  } catch (e) { c.duplicate = false; }
  c.ready = c.ownerVerified && c.phoneOk && c.addressOk && !c.duplicate && (c.hasPhotos || c.linkOk === true);
  c.score = [c.ownerVerified, c.ownerTeacher, c.phoneOk, c.addressOk, c.aboutOk, c.hasPhotos, c.linkOk === true, !c.duplicate].filter(Boolean).length;
  c.at = Date.now();
  return c;
}
export function listingView(r) {
  let d = {}; try { d = JSON.parse(r.details || '{}'); } catch (e) {}
  return { id: r.id, kind: r.kind, status: r.status, name: r.name, city: r.city, address: r.address, phone: r.phone, email: r.email, link: r.link, role: r.role, details: d,
    checks: (() => { try { return JSON.parse(r.checks || '{}'); } catch (e) { return {}; } })(), ownerName: r.owner_name || '', ownerEmail: r.owner_email || '', photoCount: r.photo_n || 0, hasLogo: !!(r.haslogo || r.logo), note: r.admin_note || '', createdAt: r.created_at, updatedAt: r.updated_at };
}
// The person's role inside a listing: 'owner', 'secretary' (shown as Manager), 'manager' (shown as Teacher) or null.
// 'manager' has meant teacher in the database since the beginning, so the newer Manager role is stored as 'secretary'.
export const isLead = (role) => role === 'owner' || role === 'secretary';   // sees and runs the whole school
export const isStaffRole = (role) => isLead(role) || role === 'manager';
export async function spaceRole(env, u, row) {
  if (!u || !row) return null;
  const em = String(u.email || '').toLowerCase();
  if ((row.owner_email && row.owner_email === em) || (row.user_id && row.user_id === u.id)) return 'owner';
  const m = await env.DB.prepare("SELECT role FROM listing_members WHERE listing_id = ? AND email = ? AND role IN ('manager', 'secretary') AND status = 'active'").bind(row.id, em).first();
  return m ? m.role : null;
}
// Everyone who belongs to a school: staff (see spaceRole) or student. Returns { role, member } or null.
export async function spaceAccess(env, u, row) {
  if (!u || !row) return null; const em = String(u.email || '').toLowerCase();
  if ((row.owner_email && row.owner_email === em) || (row.user_id && row.user_id === u.id)) return { role: 'owner', member: null };
  const m = await env.DB.prepare('SELECT * FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, em).first();   // one question instead of two
  if (m && m.status === 'active' && (m.role === 'manager' || m.role === 'secretary')) return { role: m.role, member: null };
  return m ? { role: m.status === 'active' ? 'student' : m.status === 'rejected' ? 'rejected' : 'pending', member: m } : null;   // active staff were returned above
}
// ---- guardians. A child without an account of their own is a users row with an address under CHILD_DOMAIN, so classes, marks and lists work for them like for anyone else.
export const CHILD_DOMAIN = '@child.invalid';
export const isChildMail = (e) => String(e || '').endsWith(CHILD_DOMAIN);
// The person a request is about: normally yourself; with a child's id, that child, but only for their guardian.
export async function actingAs(env, u, childId) {
  if (!childId) return { user: u, guardian: null };
  if (!AD_ID.test(String(childId))) return null;
  const c = await env.DB.prepare('SELECT c.* FROM guardians g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = ? AND g.child_id = ?').bind(u.id, childId).first();
  return c ? { user: c, guardian: u } : null;
}
export const ageOf = (birthday) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday || ''); if (!m) return null; const n = new Date(); return n.getUTCFullYear() - m[1] - ((n.getUTCMonth() + 1) * 100 + n.getUTCDate() < +m[2] * 100 + +m[3] ? 1 : 0); };
export const cleanText = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
export const validDay = (v) => { const t = String(v || '').trim(); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); if (!m) return ''; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && +m[1] > 2000 ? t : ''; };
export const validClass = (v) => { const t = String(v == null ? '' : v).trim().toLowerCase(); return /^(kg|\d{1,2})$/.test(t) ? t : ''; };

// ---------------------------------------------------------------- photos
// A picture sent as a data URL: jpeg, png or webp only, and not larger than `max` characters.
export function dataImage(v, max = 1400000) {
  const s = String(v || ''); if (s.length > max) return null;
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+=*$/.test(s)) return null;
  const idx = s.indexOf(','); const b64 = idx >= 0 ? s.slice(idx + 1) : '';
  if (Math.floor(b64.length * 3 / 4) >= 1048576) return null;
  return s;
}

// ---- classes (grades, subjects, groups inside one school) ----
export const CLASS_NAME_MAX = 100; // letters in a class name (also maxlength in site/Space.html)
export const classKey = (v) => { const t = String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24); return t || ''; };
// A school or tuition without its logo picture (that is only read by /api/listings/photo). LROWL is the same for a table called l.
export const LROW = 'id, user_id, kind, status, checks, name, city, address, phone, email, link, role, details, owner_name, owner_email, photo_n, admin_note, created_at, updated_at, length(logo) > 0 AS haslogo';
export const LROWL = 'l.id, l.user_id, l.kind, l.status, l.checks, l.name, l.city, l.address, l.phone, l.email, l.link, l.role, l.details, l.owner_name, l.owner_email, l.photo_n, l.admin_note, l.created_at, l.updated_at, length(l.logo) > 0 AS haslogo';
// For pages that refresh by themselves: the browser sends the mark (h) of what it already has, and gets a tiny 'same' answer when nothing changed.
export async function jsonIfNew(request, out) {
  const h = (await sha256(JSON.stringify(out))).slice(0, 16); const same = new URL(request.url).searchParams.get('h') === h;
  return json(same ? { ok: true, same: true } : { ...out, h });
}
// a stored picture as a normal, cacheable image answer
export function picture(data, cache) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data || ''); if (!m) return new Response('not found', { status: 404 });
  return new Response(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)), { headers: { 'Content-Type': m[1], 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } });
}
export const parseAud = (v) => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch (e) { return []; } };
// What this person may see or touch in this school: every class (owner, manager), the assigned classes (teacher) or the classes they joined (student).
export const CLASS_SQL = 'SELECT key, name, parent FROM classes WHERE listing_id = ? ORDER BY created_at ASC, name ASC LIMIT 400';
export async function classCtx(env, row, u, role, csReady = null) {
  const my = String((u && u.email) || '').toLowerCase();   // both questions travel to the database together
  const own = role === 'manager' ? env.DB.prepare("SELECT class_key, '' AS subject FROM class_teachers WHERE listing_id = ?1 AND email = ?2 UNION ALL SELECT class_key, subject FROM subject_teachers WHERE listing_id = ?1 AND email = ?2").bind(row.id, my).all() : role === 'student' ? env.DB.prepare("SELECT class_key FROM class_students WHERE listing_id = ? AND email = ? AND status = 'active'").bind(row.id, my).all() : null;
  const [csR, r] = await Promise.all([csReady || env.DB.prepare(CLASS_SQL).bind(row.id).all(), own]); const cs = csR.results || [];
  // grades in order, each followed by its sections; a section is shown as "Grade 10 A"
  const grades = cs.filter((c) => !c.parent), classes = [];
  for (const g of grades) { classes.push({ key: g.key, name: g.name, parent: '', label: g.name }); cs.filter((c) => c.parent === g.key).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).forEach((c) => classes.push({ key: c.key, name: g.name + ' ' + c.name, parent: g.key, label: c.name })); }
  const parentOf = Object.fromEntries(classes.map((c) => [c.key, c.parent])); const me = String((u && u.email) || '').toLowerCase(); const mine = new Set(), full = new Set(), subj = {};
  if (isLead(role)) classes.forEach((c) => { mine.add(c.key); full.add(c.key); });
  else if (role === 'manager') {
    // class teacher: the whole class. Subject teacher: sees the class, but only their own subjects can be marked. Whoever teaches a grade teaches all its sections.
    (r.results || []).forEach((x) => { for (const c of classes) if (c.key === x.class_key || c.parent === x.class_key) { mine.add(c.key); if (x.subject) (subj[c.key] = subj[c.key] || new Set()).add(x.subject); else full.add(c.key); } });
  }
  else if (role === 'student') { (r.results || []).forEach((x) => mine.add(x.class_key)); }
  const teaches = (key, subject) => full.has(key) || !!(subj[key] && subj[key].has(subject));
  const see = new Set(mine); mine.forEach((k) => { if (parentOf[k]) see.add(parentOf[k]); });   // what is sent to a grade is also read by the teachers of its sections
  return { classes, mine, see, full, teaches, parentOf, names: Object.fromEntries(classes.map((c) => [c.key, c.name])) };
}
// Can this person see something sent to `aud`?
export const audVisible = (aud, role, mine) => isLead(role) || aud.includes('*') || aud.some((k) => mine.has(k));
// Check the audience a person picked when posting. Owner and manager: everyone or any class. Teacher: only their own classes.
export function checkAudience(raw, role, ctx) {
  const a = Array.isArray(raw) ? [...new Set(raw.filter((x) => typeof x === 'string'))] : []; if (!a.length) return null;
  if (a.includes('*')) return isLead(role) ? ['*'] : null;
  const ok = new Set(ctx.classes.map((c) => c.key));
  for (const k of a) { if (!ok.has(k)) return null; if (!ctx.mine.has(k)) return null; }
  return a;
}

// ---- pictures of a school (table listing_photos, one row each)
export async function savePhotos(env, listingId, photos, from = 0) {
  for (let i = 0; i < photos.length; i++) await env.DB.prepare('INSERT INTO listing_photos (id, listing_id, pos, image) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), listingId, from + i, photos[i]).run();
}
export async function countPhotos(env, listingId) {
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_photos WHERE listing_id = ?').bind(listingId).first()).n;
  await env.DB.prepare('UPDATE listings SET photo_n = ?, updated_at = ? WHERE id = ?').bind(n, Date.now(), listingId).run(); return n;
}
// ---- messages: always between ONE member of staff and ONE student or guardian, never two students.
export const pairOf = (a, b) => [a, b].sort().join('|');
export const personId = async (listingId, email) => (await sha256('dm|' + listingId + '|' + email)).slice(0, 24);   // so students never receive staff emails
// Everyone this person may write to in this school -> Map(email -> { email, name, role, of }).
// `child` = the child a guardian is acting for; the guardian writes under their own name. For staff, guardians appear next to the students.
export async function dmPartners(env, row, u, role, child = null) {
  const out = new Map(); const me = String(u.email || '').toLowerCase();
  const add = (email, name, r, of) => { if (!email || email === me || isChildMail(email)) return; const h = out.get(email); if (h) { if (of && h.role === 'guardian' && !h.of.includes(of)) h.of.push(of); return; } out.set(email, { email, name: name || email.split('@')[0], role: r, of: of ? [of] : [] }); };
  if (role === 'student') {
    const se = String((child || u).email).toLowerCase(); const oe = String(row.owner_email || '').toLowerCase(); const o = await env.DB.prepare('SELECT name FROM users WHERE lower(email) = ?').bind(oe).first(); add(oe, (o && o.name) || row.owner_name || 'Owner', 'owner');
    const r = await env.DB.prepare("SELECT m.email, m.role, u.name FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.listing_id = ?1 AND m.status = 'active' AND (m.role = 'secretary' OR (m.role = 'manager' AND m.email IN (SELECT t.email FROM class_staff t JOIN class_students s ON s.listing_id = t.listing_id AND s.class_key = t.class_key WHERE t.listing_id = ?1 AND s.email = ?2 AND s.status = 'active')))").bind(row.id, se).all();
    (r.results || []).forEach((x) => add(x.email, x.name, x.role));
  } else if (isStaffRole(role)) {
    const mineOnly = isLead(role) ? '' : " AND m.email IN (SELECT s.email FROM class_students s JOIN class_staff t ON t.listing_id = s.listing_id AND t.class_key = s.class_key WHERE s.listing_id = ?1 AND s.status = 'active' AND t.email = ?2)";
    const r = await env.DB.prepare(`SELECT m.email, u.name, lower(g.email) AS gmail, g.name AS gname FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email LEFT JOIN guardians gd ON gd.child_id = u.id LEFT JOIN users g ON g.id = gd.guardian_id WHERE m.listing_id = ?1 AND m.role = 'student' AND m.status = 'active' AND ?2 != ''${mineOnly} LIMIT 1200`).bind(row.id, me).all();
    (r.results || []).forEach((x) => add(x.email, x.name, 'student')); (r.results || []).forEach((x) => { if (x.gmail) add(x.gmail, x.gname, 'guardian', x.name || ''); });
  }
  return out;
}
// Unread messages per sender for this person -> { email: n }
export async function dmUnread(env, listingId, me) {
  const r = await env.DB.prepare("SELECT d.sender_email AS e, COUNT(*) AS n FROM dm_messages d LEFT JOIN dm_reads r ON r.listing_id = d.listing_id AND r.pair = d.pair AND r.email = ?2 WHERE d.listing_id = ?1 AND d.sender_email != ?2 AND instr('|' || d.pair || '|', '|' || ?2 || '|') > 0 AND d.created_at > COALESCE(r.read_at, 0) GROUP BY d.sender_email").bind(listingId, me).all();
  return Object.fromEntries((r.results || []).map((x) => [x.e, x.n]));
}

// A child's profile with no guardian left has nobody who can open it: remove it with its places, marks and lists.
export async function removeChildProfile(env, child) {
  const e = child.email;
  for (const q of ['DELETE FROM listing_members WHERE email = ?', 'DELETE FROM class_students WHERE email = ?', 'DELETE FROM applications WHERE email = ?', 'DELETE FROM subject_skips WHERE email = ?', 'DELETE FROM exam_marks WHERE email = ?', 'DELETE FROM dm_messages WHERE student_email = ?']) await env.DB.prepare(q).bind(e).run();
  await env.DB.prepare('DELETE FROM users WHERE id = ? AND is_child = 1').bind(child.id).run();
}
export async function removeOrphanChildren(env, guardianId) {
  const r = await env.DB.prepare('SELECT c.id, c.email FROM guardians g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = ? AND c.is_child = 1 AND (SELECT COUNT(*) FROM guardians x WHERE x.child_id = c.id) = 1').bind(guardianId).all();
  for (const c of r.results || []) await removeChildProfile(env, c);
}
// Where a teacher goes when their application is accepted: the classes they asked for. In a class with subjects they get only the subjects they named there,
// otherwise the whole class. Someone who named only subjects gets the one class that has it. -> [{ key, name, subjects: [] }]   (no subjects = class teacher)
export function teacherPlan(app, classes, subjects) {
  if (!app) return []; const grades = classes.filter((c) => !c.parent); const low = (x) => String(x || '').trim().toLowerCase(); const want = new Set((app.subjects || []).map(low));
  const inClass = (k) => subjects.filter((s) => s.class_key === k).map((s) => s.name);
  const keys = Array.isArray(app.keys) ? app.keys : grades.filter((c) => (app.classes || []).some((n) => low(n) === low(c.name))).map((c) => c.key);
  const out = grades.filter((c) => keys.includes(c.key)).map((c) => ({ key: c.key, name: c.name, subjects: inClass(c.key).filter((n) => want.has(low(n))) }));
  if (!keys.length) for (const s of want) {
    const same = grades.find((c) => low(c.key) === s || low(c.name) === s); const has = grades.filter((c) => inClass(c.key).some((n) => low(n) === s));
    const g = same || (has.length === 1 ? has[0] : null); if (!g) continue; const n = same ? null : inClass(g.key).find((x) => low(x) === s); const e = out.find((x) => x.key === g.key);
    if (!e) out.push({ key: g.key, name: g.name, subjects: n ? [n] : [] }); else if (n && e.subjects.length) e.subjects.push(n); else e.subjects = [];
  }
  return out;
}
// ---- changing an email. Schools, classes, marks, posts and messages are stored under the person's email, so all of it moves with them.
// Returns the statements for one env.DB.batch (all or nothing). ADD EVERY NEW email COLUMN HERE. The new address may already have rows (someone was invited with it): the active one wins.
export function moveEmail(env, userId, from, to, now) {
  const q = (sql) => { const n = Math.max(...[...sql.matchAll(/\?(\d)/g)].map((m) => +m[1])); return env.DB.prepare(sql).bind(...[from, to].slice(0, n)); };
  const out = [env.DB.prepare('UPDATE users SET email = ?, email_verified_at = ? WHERE id = ?').bind(to, now, userId)];   // fails when the address is taken, and then nothing below happens
  for (const [t, keys] of [['listing_members', ['listing_id']], ['class_students', ['listing_id', 'class_key']]]) {
    const same = keys.map((k) => `x.${k} = ${t}.${k}`).join(' AND ');
    out.push(q(`DELETE FROM ${t} WHERE email = ?2 AND EXISTS (SELECT 1 FROM ${t} x WHERE x.email = ?1 AND ${same} AND (x.status = 'active' OR ${t}.status != 'active'))`), q(`DELETE FROM ${t} WHERE email = ?1 AND EXISTS (SELECT 1 FROM ${t} x WHERE x.email = ?2 AND ${same})`), q(`UPDATE ${t} SET email = ?2 WHERE email = ?1`));
  }
  for (const t of ['class_teachers', 'subject_teachers', 'subject_skips', 'applications', 'exam_marks']) out.push(q(`UPDATE OR REPLACE ${t} SET email = ?2 WHERE email = ?1`));
  for (const [t, c] of [['listings', 'owner_email'], ['listings', 'email'], ['listing_members', 'added_by'], ['announcements', 'author_email'], ['ann_comments', 'author_email'], ['exams', 'author_email'], ['dm_messages', 'sender_email'], ['dm_messages', 'student_email'], ['dm_reads', 'email']]) out.push(q(`UPDATE OR REPLACE ${t} SET ${c} = ?2 WHERE lower(${c}) = ?1`));
  // a conversation is stored as both addresses, sorted, with | between them (pairOf)
  const other = "CASE WHEN substr(pair, 1, length(?1) + 1) = ?1 || '|' THEN substr(pair, length(?1) + 2) ELSE substr(pair, 1, length(pair) - length(?1) - 1) END";
  for (const t of ['dm_messages', 'dm_reads']) out.push(q(`UPDATE OR REPLACE ${t} SET pair = min(?2, ${other}) || '|' || max(?2, ${other}) WHERE substr(pair, 1, length(?1) + 1) = ?1 || '|' OR substr(pair, -length(?1) - 1) = '|' || ?1`));
  return out;
}
// ---- library. Keep LIBRARY the same as PY.lib in site/runtime.js.
export const LIBRARY = { school: ['preschool', 'kg', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10', 'g11', 'g12', 'uni'], lang: ['myanmar', 'english', 'chinese', 'japanese', 'thai', 'korean'], hobby: ['football', 'badminton', 'basketball', 'swimming', 'chess', 'music', 'guitar', 'piano', 'violin', 'art', 'dance', 'coding'], exam: ['ielts', 'toefl', 'sat', 'ged', 'igcse', 'alevel'], story: ['kids', 'folk', 'jataka', 'fantasy', 'horror', 'adventure', 'mystery', 'romance', 'comedy', 'scifi', 'historical', 'comic', 'short', 'novel', 'poem', 'bio', 'motive'] };
// Files sit in the database in pieces, so there is a limit on all books together (the free database holds 500 MB and must keep room for the schools).
export const LIB_PART = 245760, LIB_MAX_FILE = 25 * 1024 * 1024, LIB_MAX_ALL = 250 * 1024 * 1024;
export const LIB_TOPICS = Object.values(LIBRARY).flat();
// Saving a book to the device will be for members only. There is no membership yet, so nobody has it: decide it here when there is.
export const canDownloadBooks = (env, user) => false;
export const libTopics = (r) => { const t = parseAud(r.topics).filter((x) => LIB_TOPICS.includes(x)); return t.length ? t : [r.topic]; };
export const libView = (r) => ({ id: r.id, section: r.section, topic: r.topic, topics: libTopics(r), coverV: r.cover_v || 0, subject: r.subject, title: r.title, author: r.author, about: r.about, lang: r.lang, permission: r.permission, proof: r.proof, link: r.link, pages: r.pages, size: r.size, hasCover: !!r.hc, live: r.status === 'live', createdAt: r.created_at });

// The email an owner gets when their school or tuition is approved. One normal account does everything: no "owner account".
export function approvedMail(l) {
  const page = `https://pyinnyar.app/${l.kind === 'tuition' ? 'Class' : 'School'}?id=${l.id}`, my = l.kind === 'tuition' ? 'သင်တန်း' : 'ကျောင်း', en = l.kind === 'tuition' ? 'tuition' : 'school';
  return [`အတည်ပြုပြီးပါပြီ / Approved: ${l.name}`,
    `မင်္ဂလာပါ ${l.ownerName || ''}၊\n\nသတင်းကောင်းပါ။ "${l.name}" (${my}) ကို အတည်ပြုပြီးပါပြီ။ ယခု pyinnyar.app ၏ ပင်မစာမျက်နှာတွင် လူတိုင်း မြင်နိုင်ပါပြီ။\n\nသင့်${my} စာမျက်နှာ - ${page}\n\nစီမံခန့်ခွဲရန် -\n၁။ pyinnyar.app တွင် ဤအီးမေးလ် (${l.ownerEmail}) ဖြင့် ဝင်ပါ။ အကောင့်မရှိသေးပါက ဤအီးမေးလ်ဖြင့် ပုံမှန်အကောင့် တစ်ခု ဖွင့်ပါ။ ပိုင်ရှင်အတွက် သီးသန့်အကောင့် မလိုပါ။\n၂။ "ပညာရေး" ကို နှိပ်ပြီး "${l.name}" ကို ဖွင့်ပါ။\n၃။ အတန်းများ ထည့်ပါ၊ မန်နေဂျာနှင့် ဆရာများ ထည့်ပါ၊ လျှောက်ထားသူများကို လက်ခံပါ၊ ကြေညာချက် တင်ပါ။\n\nအကောင့်တစ်ခုတည်းဖြင့် အခြားကျောင်းများတွင် တက်ရောက်ခြင်း၊ သင်ကြားခြင်းလည်း ပြုလုပ်နိုင်ပါသည်။\n\nPyin Nyar\n\n---\n\nHello ${l.ownerName || ''},\n\nGood news: "${l.name}" is approved. Everyone can now see it on the pyinnyar.app home page.\n\nYour ${en}'s page: ${page}\n\nTo manage it:\n1. Log in at pyinnyar.app with this email (${l.ownerEmail}). No account yet? Create a normal one with this email. There is no separate owner account.\n2. Tap Learning and open "${l.name}".\n3. Add classes, add managers and teachers, accept people who apply, and post news.\n\nThe same account also lets you study or teach at other places.\n\nPyin Nyar`];
}
