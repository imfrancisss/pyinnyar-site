import { json, readJson, userFromSession, spaceRole, sameOrigin, classCtx, cleanText, rateLimited, AD_ID } from '../../../src/lib.js';
const hhmm = (v) => { const t = String(v || '').trim(); const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(t); return m ? String(m[1]).padStart(2, '0') + ':' + m[2] : ''; };
// POST { id, action: 'copy', from, to } copies a whole week into a class that has no lessons yet.
// POST { id, action: add|remove, key, weekdays: [1..7] (every week) | dates: ['YYYY-MM-DD', ...] (only on those days), start, end?, title, note?, mode?: 'person'|'online' (tuition only) | tid }
// The owner and manager can edit every class's weekly timetable, a teacher only the classes they run. Students only read it (in /api/space/get).
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const rk = 'tt:' + u.id; const [row, cnt, limited] = await Promise.all([env.DB.prepare("SELECT id, user_id, owner_email, status, kind, name FROM listings WHERE id = ? AND status = 'approved'").bind(b.id).first(), env.DB.prepare('SELECT COUNT(*) AS n FROM timetable WHERE listing_id = ?').bind(b.id).first(), rateLimited(env, rk, 200, 24 * 3600 * 1000)]); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const role = await spaceRole(env, u, row); if (!role) return json({ ok: false, error: 'forbidden' }, 403);
  const ctx = await classCtx(env, row, u, role);
  if (b.action === 'remove') {
    if (!AD_ID.test(String(b.tid || ''))) return json({ ok: false, error: 'bad_request' }, 400);
    const it = await env.DB.prepare('SELECT class_key FROM timetable WHERE id = ? AND listing_id = ?').bind(b.tid, row.id).first(); if (!it) return json({ ok: false, error: 'not_found' }, 404);
    if (!ctx.mine.has(it.class_key)) return json({ ok: false, error: 'forbidden' }, 403);
    await env.DB.prepare('DELETE FROM timetable WHERE id = ?').bind(b.tid).run(); return json({ ok: true });
  }
  if (b.action === 'copy') {
    const from = String(b.from || ''), to = String(b.to || ''); if (from === to || !ctx.mine.has(from) || !ctx.mine.has(to)) return json({ ok: false, error: 'forbidden' }, 403);
    if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM timetable WHERE listing_id = ? AND class_key = ? AND length(on_date) = 0').bind(row.id, to).first()).n) return json({ ok: false, error: 'not_empty' }, 409);
    if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM timetable WHERE listing_id = ?').bind(row.id).first()).n > 1500) return json({ ok: false, error: 'too_many' }, 400);
    await env.DB.prepare("INSERT INTO timetable (id, listing_id, class_key, weekday, start_time, end_time, title, note, mode, created_at) SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))), listing_id, ?1, weekday, start_time, end_time, title, note, mode, ?2 FROM timetable WHERE listing_id = ?3 AND class_key = ?4 AND on_date = ''").bind(to, Date.now(), row.id, from).run();
    return json({ ok: true });
  }
  if (b.action !== 'add') return json({ ok: false, error: 'bad_action' }, 400);
  const key = String(b.key || ''); if (!ctx.mine.has(key)) return json({ ok: false, error: 'forbidden' }, 403);
  const start = hhmm(b.start); const end = b.end ? hhmm(b.end) : ''; const title = cleanText(b.title, 100);
  const day0 = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), dayN = new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10);
  const real = (x) => /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(Date.parse(x)) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x && x >= day0 && x <= dayN;
  // one row per chosen day: a weekday that repeats every week, or one date
  const days = Array.isArray(b.dates) ? [...new Set(b.dates.map(String))].map((x) => (real(x) ? [((new Date(x + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1, x] : null)) : [...new Set((Array.isArray(b.weekdays) ? b.weekdays : [b.weekday]).map((x) => parseInt(x, 10)))].map((x) => (x >= 1 && x <= 7 ? [x, ''] : null));
  if (!days.length || days.length > 62 || days.includes(null) || !start || (b.end && !end) || !title) return json({ ok: false, error: 'bad_text' }, 400);
  if (end && end <= start) return json({ ok: false, error: 'bad_time' }, 400);
  const n = cnt.n; if (n + days.length > 2000) return json({ ok: false, error: 'too_many' }, 400);
  if (limited) return json({ ok: false, error: 'rate_limited' }, 429);
  const rows = days.map(([weekday, date]) => ({ id: crypto.randomUUID(), weekday, date })); const at = Date.now(), note = cleanText(b.note, 60), mode = row.kind === 'tuition' && ['person', 'online'].includes(b.mode) ? b.mode : '', ins = env.DB.prepare('INSERT INTO timetable (id, listing_id, class_key, weekday, on_date, start_time, end_time, title, note, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  await env.DB.batch([...rows.map((x) => ins.bind(x.id, row.id, key, x.weekday, x.date, start, end, title, note, mode, at)), env.DB.prepare('INSERT INTO rate_events (key, created_at) VALUES (?, ?)').bind(rk, at)]);
  return json({ ok: true, added: rows.length, rows });
}
