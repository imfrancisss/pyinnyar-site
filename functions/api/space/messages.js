import { json, readJson, userFromSession, spaceAccess, sameOrigin, rateLimited, noteEvent, cleanText, dataImage, isStaffRole, pairOf, personId, dmPartners, dmUnread, actingAs, AD_ID } from '../../../src/lib.js';
// Messages inside a school: always one member of staff (owner, manager, or a teacher of the class) and one student or guardian.
// A guardian passes as=childId and writes under their own name.
// Two students can never write to each other. People are addressed by an opaque `pid`, so no email is ever sent to the browser.
// GET ?id=            -> the people I can write to, with the last message and unread number
// GET ?id=&with=pid   -> one conversation (oldest first), and marks it as read
// GET ?id=&with=pid&img=messageId -> one picture from that conversation
// POST { id, to: pid, body, image? }
async function ctx(request, env, id, as) {
  const u = await userFromSession(request, env); if (!u) return { err: json({ ok: false, error: 'signin' }, 401) };
  if (!AD_ID.test(String(id || ''))) return { err: json({ ok: false, error: 'bad_request' }, 400) };
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(id).first(); if (!row) return { err: json({ ok: false, error: 'not_found' }, 404) };
  const who = await actingAs(env, u, as); if (!who) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  const acc = await spaceAccess(env, who.user, row); if (!acc || !((isStaffRole(acc.role) && !who.guardian) || acc.role === 'student')) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  const people = []; for (const p of (await dmPartners(env, row, u, acc.role, who.guardian ? who.user : null)).values()) people.push({ ...p, pid: await personId(row.id, p.email) });
  return { u, row, role: acc.role, child: who.guardian ? who.user : null, me: String(u.email).toLowerCase(), people };
}
const pub = (p) => ({ pid: p.pid, name: p.name, role: p.role, of: p.of });
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams; const c = await ctx(request, env, q.get('id'), q.get('as')); if (c.err) return c.err;
  const { row, me, people } = c;
  if (q.get('with')) {
    const w = people.find((p) => p.pid === q.get('with')); if (!w) return json({ ok: false, error: 'forbidden' }, 403);
    const pair = pairOf(me, w.email);
    if (q.get('img')) {
      const x = await env.DB.prepare('SELECT image FROM dm_messages WHERE id = ? AND listing_id = ? AND pair = ?').bind(q.get('img'), row.id, pair).first(); const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec((x && x.image) || '');
      if (!m) return new Response('not found', { status: 404 });
      return new Response(Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0)), { headers: { 'Content-Type': m[1], 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
    }
    const r = await env.DB.prepare('SELECT * FROM (SELECT id, sender_email, body, length(image) > 0 AS pic, created_at, exam_id, student_email FROM dm_messages WHERE listing_id = ? AND pair = ? ORDER BY created_at DESC LIMIT 60) ORDER BY created_at ASC').bind(row.id, pair).all();
    const list = r.results || []; const last = list.length ? list[list.length - 1].created_at : 0;
    if (last) await env.DB.prepare('INSERT INTO dm_reads (listing_id, pair, email, read_at) VALUES (?, ?, ?, ?) ON CONFLICT (listing_id, pair, email) DO UPDATE SET read_at = excluded.read_at WHERE excluded.read_at > dm_reads.read_at').bind(row.id, pair, me, last).run();
    // an automatic message about marks shows them as they are now; if they were all removed the message disappears
    const about = (x) => x.student_email || (c.role === 'student' ? me : w.email); const ex = {}; const ids = [...new Set(list.map((x) => x.exam_id).filter(Boolean))];
    if (ids.length) ((await env.DB.prepare("SELECT e.sheet, e.subject, e.title, e.kind, e.max_score, m.score, m.email, u.name FROM exams e JOIN exam_marks m ON m.exam_id = e.id LEFT JOIN users u ON lower(u.email) = m.email WHERE e.listing_id = ? AND e.status = 'sent' AND e.sheet IN (SELECT value FROM json_each(?)) AND m.email IN (SELECT value FROM json_each(?)) ORDER BY e.created_at ASC, e.subject ASC").bind(row.id, JSON.stringify(ids), JSON.stringify([...new Set(list.filter((x) => x.exam_id).map(about))])).all()).results || []).forEach((x) => { const k = x.sheet + '|' + x.email; (ex[k] = ex[k] || { title: x.title, student: x.email === me || x.email === w.email ? '' : x.name || '', items: [] }).items.push({ subject: x.subject, kind: x.kind, max: x.max_score, score: x.score }); });
    const seen = await env.DB.prepare('SELECT read_at FROM dm_reads WHERE listing_id = ? AND pair = ? AND email = ?').bind(row.id, pair, w.email).first(); const readAt = seen ? seen.read_at : 0;
    return json({ ok: true, with: pub(w), messages: list.filter((x) => !x.exam_id || ex[x.exam_id + '|' + about(x)]).map((x) => ({ read: x.created_at <= readAt, id: x.id, mine: x.sender_email === me, body: x.body, hasImage: !!x.pic, exam: x.exam_id ? ex[x.exam_id + '|' + about(x)] : null, createdAt: x.created_at })) }, 200, { 'Cache-Control': 'no-store' });
  }
  const r = await env.DB.prepare("SELECT pair, substr(body, 1, 90) AS body, created_at, sender_email, MAX(created_at) AS mx FROM dm_messages WHERE listing_id = ?1 AND instr('|' || pair || '|', '|' || ?2 || '|') > 0 GROUP BY pair").bind(row.id, me).all();
  const last = {}; (r.results || []).forEach((x) => { last[x.pair] = x; }); const un = await dmUnread(env, row.id, me);
  const list = people.map((p) => { const l = last[pairOf(me, p.email)]; return { ...pub(p), last: l ? l.body : '', lastPic: !!l && !l.body, lastAt: l ? l.created_at : 0, lastMine: !!l && l.sender_email === me, unread: un[p.email] || 0 }; });
  const rank = { owner: 0, secretary: 1, manager: 2, student: 3, guardian: 4 };
  list.sort((a, b) => (b.lastAt - a.lastAt) || (rank[a.role] - rank[b.role]) || a.name.localeCompare(b.name));
  return json({ ok: true, people: list }, 200, { 'Cache-Control': 'no-store' });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 1600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const c = await ctx(request, env, b.id, b.as); if (c.err) return c.err; const { u, row, me, people } = c;
  const w = people.find((p) => p.pid === String(b.to || '')); if (!w) return json({ ok: false, error: 'forbidden' }, 403);
  const body = cleanText(b.body, 1000); const img = b.image ? dataImage(b.image, 1400000) : '';
  if (b.image && !img) return json({ ok: false, error: 'bad_photos' }, 400); if (!body && !img) return json({ ok: false, error: 'bad_text' }, 400);
  const key = 'dm:' + u.id; if (await rateLimited(env, key, 300, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  await env.DB.prepare('INSERT INTO dm_messages (id, listing_id, pair, sender_email, sender_name, body, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, pairOf(me, w.email), me, u.name, body, img || '', Date.now()).run();
  return json({ ok: true });
}
