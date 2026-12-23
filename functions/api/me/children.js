import { json, readJson, userFromSession, sameOrigin, sha256, rateLimited, noteEvent, cleanText, validBirthday, ageOf, removeChildProfile, STUDY_LEVELS, CHILD_DOMAIN, AD_ID } from '../../../src/lib.js';
// Guardians and children. Any account can be a guardian; a child is linked to at most two.
// GET -> { children: [...], guardians: [...] }
// POST { action: 'add', name, birthday, studyLevel }     a child without an account of their own; the guardian runs the profile
//      { action: 'edit', child, name, birthday, studyLevel }   (only such a child)
//      { action: 'code' }                                 a student makes a code (24 hours) and gives it to their guardian
//      { action: 'link', code }                           the guardian types it. Handing over the code is the student's consent.
//      { action: 'remove', child }                        the guardian unlinks; a child's profile without any other guardian is deleted
//      { action: 'removeGuardian', guardian }             the student unlinks, only from the age of 16
const MAX_G = 2, MAX_C = 12, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const kid = (c) => ({ id: c.id, name: c.name, avatar: c.avatar || '', birthYear: (c.birthday || '').slice(0, 4), studyLevel: c.study_level || '', managed: !!c.is_child, ...(c.is_child ? { birthday: c.birthday } : {}) });
async function state(env, u) {
  const c = await env.DB.prepare('SELECT c.* FROM guardians g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = ? ORDER BY g.created_at ASC').bind(u.id).all();
  const g = await env.DB.prepare('SELECT u.id, u.name, u.avatar FROM guardians g JOIN users u ON u.id = g.guardian_id WHERE g.child_id = ? ORDER BY g.created_at ASC').bind(u.id).all(); const age = ageOf(u.birthday);
  return { children: (c.results || []).map(kid), guardians: (g.results || []).map((x) => ({ id: x.id, name: x.name, avatar: x.avatar || '' })), canUnlink: age !== null && age >= 16 };
}
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  return json({ ok: true, ...(await state(env, u)) }, 200, { 'Cache-Control': 'no-store' });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const key = 'children:' + u.id; if (await rateLimited(env, key, 40, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const now = Date.now(); const done = async (more = {}) => json({ ok: true, ...more, ...(await state(env, u)) });
  const count = async (col, id) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM guardians WHERE ${col} = ?`).bind(id).first()).n;
  if (b.action === 'add' || b.action === 'edit') {
    const name = cleanText(b.name, 120); const birthday = validBirthday(b.birthday); const level = STUDY_LEVELS.includes(b.studyLevel) ? b.studyLevel : '';
    if (!name) return json({ ok: false, error: 'bad_name' }, 400); if (!birthday) return json({ ok: false, error: 'bad_birthday' }, 400); if (!level) return json({ ok: false, error: 'bad_level' }, 400);
    if (ageOf(birthday) >= 18) return json({ ok: false, error: 'adult' }, 400);
    if (b.action === 'edit') {
      const r = await env.DB.prepare('UPDATE users SET name = ?, birthday = ?, study_level = ? WHERE id = ? AND is_child = 1 AND id IN (SELECT child_id FROM guardians WHERE guardian_id = ?)').bind(name, birthday, level, String(b.child || ''), u.id).run();
      return r.meta && r.meta.changes ? done() : json({ ok: false, error: 'not_found' }, 404);
    }
    if (await count('guardian_id', u.id) >= MAX_C) return json({ ok: false, error: 'too_many' }, 400);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO users (id, email, role, name, phone, birthday, occupation, study_level, is_child, created_at) VALUES (?, ?, 'student', ?, '', ?, 'student', ?, 1, ?)").bind(id, 'child-' + id + CHILD_DOMAIN, name, birthday, level, now).run();
    await env.DB.prepare('INSERT INTO guardians (child_id, guardian_id, created_at) VALUES (?, ?, ?)').bind(id, u.id, now).run(); return done({ child: id });
  }
  if (b.action === 'code') {
    if (await count('child_id', u.id) >= MAX_G) return json({ ok: false, error: 'too_many' }, 400);
    const r = crypto.getRandomValues(new Uint32Array(8)); const code = [...r].map((x) => LETTERS[x % LETTERS.length]).join('');
    await env.DB.prepare('INSERT INTO guardian_codes (child_id, code_hash, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (child_id) DO UPDATE SET code_hash = ?2, expires_at = ?3').bind(u.id, await sha256('guardian|' + code), now + 24 * 3600 * 1000).run();
    return json({ ok: true, code: code.slice(0, 4) + '-' + code.slice(4) });
  }
  if (b.action === 'link') {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 8) return json({ ok: false, error: 'bad_code' }, 400);
    const row = await env.DB.prepare('SELECT child_id FROM guardian_codes WHERE code_hash = ? AND expires_at > ?').bind(await sha256('guardian|' + code), now).first(); if (!row) return json({ ok: false, error: 'bad_code' }, 400);
    if (row.child_id === u.id) return json({ ok: false, error: 'self' }, 400);
    if (await env.DB.prepare('SELECT 1 AS x FROM guardians WHERE child_id = ? AND guardian_id = ?').bind(u.id, row.child_id).first()) return json({ ok: false, error: 'self' }, 400);   // your own guardian cannot become your child
    if (await count('child_id', row.child_id) >= MAX_G || await count('guardian_id', u.id) >= MAX_C) return json({ ok: false, error: 'too_many' }, 400);
    await env.DB.prepare('INSERT OR IGNORE INTO guardians (child_id, guardian_id, created_at) VALUES (?, ?, ?)').bind(row.child_id, u.id, now).run(); await env.DB.prepare('DELETE FROM guardian_codes WHERE child_id = ?').bind(row.child_id).run(); return done({ child: row.child_id });
  }
  if (b.action === 'remove') {
    if (!AD_ID.test(String(b.child || ''))) return json({ ok: false, error: 'bad_request' }, 400);
    const c = await env.DB.prepare('SELECT c.id, c.email, c.is_child FROM guardians g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = ? AND g.child_id = ?').bind(u.id, b.child).first(); if (!c) return json({ ok: false, error: 'not_found' }, 404);
    if (c.is_child && await count('child_id', c.id) < 2) await removeChildProfile(env, c); else await env.DB.prepare('DELETE FROM guardians WHERE child_id = ? AND guardian_id = ?').bind(c.id, u.id).run(); return done();
  }
  if (b.action === 'removeGuardian') {
    const age = ageOf(u.birthday); if (age === null || age < 16) return json({ ok: false, error: 'too_young' }, 403);
    await env.DB.prepare('DELETE FROM guardians WHERE child_id = ? AND guardian_id = ?').bind(u.id, String(b.guardian || '')).run(); return done();
  }
  return json({ ok: false, error: 'bad_action' }, 400);
}
