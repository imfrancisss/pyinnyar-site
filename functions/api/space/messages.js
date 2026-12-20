import { json, readJson, userFromSession, spaceAccess, sameOrigin, rateLimited, noteEvent, cleanText, dataImage, normEmail, AD_ID } from '../../../src/lib.js';
const pairOf = (a, b) => [a, b].sort().join('|');
async function people(env, row) {
  const out = new Map();
  const add = (email, name, role) => { if (email) out.set(email, { email, name, role }); };
  const o = await env.DB.prepare('SELECT name FROM users WHERE lower(email) = ?').bind(String(row.owner_email || '').toLowerCase()).first();
  add(String(row.owner_email || '').toLowerCase(), (o && o.name) || row.owner_name || 'Owner', 'owner');
  const m = await env.DB.prepare("SELECT m.email, m.role, u.name FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.listing_id = ? AND m.status = 'active' LIMIT 400").bind(row.id).all();
  for (const x of m.results || []) if (x.role !== 'owner') add(x.email, x.name || x.email.split('@')[0], x.role === 'student' ? 'student' : 'manager');
  return out;
}
// GET ?id=            -> the people I can write to + my latest messages with each
// GET ?id=&with=email -> one conversation (oldest first)
// POST { id, to, body, image? } -> send a message (a student writes to teachers/owner; teachers can write to anyone in the school)
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const q = new URL(request.url).searchParams; const id = q.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const acc = await spaceAccess(env, u, row); if (!acc || acc.role === 'pending') return json({ ok: false, error: 'forbidden' }, 403);
  const me = String(u.email).toLowerCase(); const all = await people(env, row); const staff = acc.role !== 'student';
  const w = normEmail(q.get('with'));
  if (w) {
    if (!all.has(w) || w === me) return json({ ok: false, error: 'not_found' }, 404);
    if (!staff && all.get(w).role === 'student') return json({ ok: false, error: 'forbidden' }, 403);
    const r = await env.DB.prepare('SELECT id, sender_email, sender_name, body, image, created_at FROM dm_messages WHERE listing_id = ? AND pair = ? ORDER BY created_at ASC LIMIT 200').bind(id, pairOf(me, w)).all();
    return json({ ok: true, with: all.get(w), messages: (r.results || []).map((x) => ({ id: x.id, mine: x.sender_email === me, name: x.sender_name, body: x.body, image: x.image || '', createdAt: x.created_at })) }, 200, { 'Cache-Control': 'no-store' });
  }
  const mine = await env.DB.prepare("SELECT pair, body, image, created_at, sender_email FROM dm_messages WHERE listing_id = ? AND pair LIKE ? ORDER BY created_at DESC LIMIT 400").bind(id, '%' + me + '%').all();
  const last = new Map(); for (const x of mine.results || []) { const other = x.pair.split('|').find((e) => e !== me); if (other && !last.has(other)) last.set(other, x); }
  const list = [];
  for (const p of all.values()) {
    if (p.email === me) continue; if (!staff && p.role === 'student') continue;
    const l = last.get(p.email); list.push({ ...p, last: l ? (l.body || '📷') : '', lastAt: l ? l.created_at : 0, lastMine: l ? l.sender_email === me : false });
  }
  list.sort((a, b) => (b.lastAt - a.lastAt) || (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'owner' ? -1 : 1));
  return json({ ok: true, people: list }, 200, { 'Cache-Control': 'no-store' });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request, 400000); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row || row.status !== 'approved') return json({ ok: false, error: 'not_found' }, 404);
  const acc = await spaceAccess(env, u, row); if (!acc || acc.role === 'pending') return json({ ok: false, error: 'forbidden' }, 403);
  const me = String(u.email).toLowerCase(); const to = normEmail(b.to); const all = await people(env, row);
  if (!to || to === me || !all.has(to)) return json({ ok: false, error: 'bad_request' }, 400);
  if (acc.role === 'student' && all.get(to).role === 'student') return json({ ok: false, error: 'forbidden' }, 403);
  const body = cleanText(b.body, 800); const img = b.image ? dataImage(b.image, 260000) : '';
  if (b.image && !img) return json({ ok: false, error: 'bad_photos' }, 400); if (!body && !img) return json({ ok: false, error: 'bad_text' }, 400);
  const key = 'dm:' + u.id; if (await rateLimited(env, key, 200, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  await env.DB.prepare('INSERT INTO dm_messages (id, listing_id, pair, sender_email, sender_name, body, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, pairOf(me, to), me, u.name, body, img || '', Date.now()).run();
  return json({ ok: true });
}
