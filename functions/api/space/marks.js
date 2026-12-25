import { jsonIfNew, LROW, json, readJson, userFromSession, spaceAccess, isStaffRole, isLead, classCtx, actingAs, isChildMail, sameOrigin, rateLimited, noteEvent, cleanText, validDay, pairOf, AD_ID } from '../../../src/lib.js';
// Exam marks inside a school. A "sheet" is one exam of one class ("Monthly test") with separate marks for every subject; each subject is one `exams` row.
// GET ?id=&as=      staff: the sheets they may see. Student (or their guardian with as=childId): their OWN marks from subjects that were sent.
// GET ?id=&sheet=   staff: every subject of a sheet they teach, with every student's mark
// POST { id, action: 'save', sheet?, key, title, kind, max, date, subjects: [{ name, marks: [{ email, score, note }] }], send }
//      A draft is invisible to students. send = true shows every subject that has marks and writes each student (and their guardians) ONE automatic message.
//      Afterwards every save is live and a changed mark sends a new message.
// POST { id, action: 'remove', sheet }
// Everything is written with a handful of statements (json_each), whatever the number of students and subjects.
async function open(request, env, id, as) {
  const u = await userFromSession(request, env); if (!u) return { err: json({ ok: false, error: 'signin' }, 401) };
  if (!AD_ID.test(String(id || ''))) return { err: json({ ok: false, error: 'bad_request' }, 400) };
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(id).first(); if (!row) return { err: json({ ok: false, error: 'not_found' }, 404) };
  const who = await actingAs(env, u, as); if (!who) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  const acc = await spaceAccess(env, who.user, row); if (!acc || !((isStaffRole(acc.role) && !who.guardian) || acc.role === 'student')) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  return { u, row, role: acc.role, me: String(who.user.email).toLowerCase(), staff: isStaffRole(acc.role), ctx: await classCtx(env, row, who.user, acc.role) };
}
const view = (e) => ({ id: e.id, sheet: e.sheet, key: e.class_key, className: e.class_name, subject: e.subject, title: e.title, kind: e.kind, max: e.max_score, date: e.exam_date, status: e.status });
const runs = (c, e) => isLead(c.role) || c.ctx.teaches(e.class_key, e.subject);
const sheetOf = async (env, c, id) => !AD_ID.test(String(id || '')) ? [] : ((await env.DB.prepare('SELECT * FROM exams WHERE sheet = ? AND listing_id = ? ORDER BY created_at ASC, subject ASC').bind(id, c.row.id).all()).results || []).filter((e) => runs(c, e));
const marksOf = async (env, exams) => (await env.DB.prepare('SELECT m.exam_id, m.email, m.score, m.note, u.name FROM exam_marks m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.exam_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(exams.map((e) => e.id))).all()).results || [];
const nostore = { 'Cache-Control': 'no-store' };

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams; const c = await open(request, env, q.get('id'), q.get('as')); if (c.err) return c.err;
  if (!c.staff) {
    const r = await env.DB.prepare("SELECT e.*, m.score, m.note, m.created_at AS mc, m.updated_at AS mu FROM exam_marks m JOIN exams e ON e.id = m.exam_id WHERE e.listing_id = ? AND e.status = 'sent' AND m.email = ? ORDER BY CASE WHEN e.exam_date = '' THEN date(e.created_at / 1000, 'unixepoch') ELSE e.exam_date END DESC, e.created_at DESC LIMIT 300").bind(c.row.id, c.me).all();
    return jsonIfNew(request, { ok: true, marks: (r.results || []).map((e) => ({ ...view(e), score: e.score, note: e.note, updated: e.mu > e.sent_at && e.mu > e.mc })) });
  }
  if (q.get('sheet')) {
    const es = await sheetOf(env, c, q.get('sheet')); if (!es.length) return json({ ok: false, error: 'not_found' }, 404); const ms = await marksOf(env, es);
    return json({ ok: true, sheet: { id: es[0].sheet, key: es[0].class_key, className: es[0].class_name, title: es[0].title, kind: es[0].kind, max: es[0].max_score, date: es[0].exam_date, sent: es.some((e) => e.status === 'sent') },
      subjects: es.map((e) => ({ name: e.subject, status: e.status, marks: ms.filter((m) => m.exam_id === e.id).map((m) => ({ email: m.email, name: m.name || m.email.split('@')[0], score: m.score, note: m.note })) })) }, 200, nostore);
  }
  const r = await env.DB.prepare('SELECT e.*, (SELECT COUNT(*) FROM exam_marks m WHERE m.exam_id = e.id) AS n FROM exams e WHERE e.listing_id = ? ORDER BY e.created_at DESC LIMIT 600').bind(c.row.id).all(); const by = new Map();
  for (const e of (r.results || []).filter((x) => runs(c, x))) { const s = by.get(e.sheet) || { id: e.sheet, key: e.class_key, className: e.class_name, title: e.title, date: e.exam_date, subjects: [] }; s.subjects.unshift({ name: e.subject, status: e.status, count: e.n }); by.set(e.sheet, s); }
  return jsonIfNew(request, { ok: true, sheets: [...by.values()].slice(0, 200) });
}

function cleanScore(v, kind, max) {
  const s = String(v == null ? '' : v).trim(); if (!s) return '';
  if (kind === 'grade') return /^[A-Za-z0-9][A-Za-z0-9+\-*]{0,3}$/.test(s) ? s.toUpperCase() : null;
  return /^\d{1,4}(\.\d)?$/.test(s) && Number(s) <= max ? String(Number(s)) : null;
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 600000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const c = await open(request, env, b.id); if (c.err) return c.err; if (!c.staff) return json({ ok: false, error: 'forbidden' }, 403);
  const old = b.sheet ? await sheetOf(env, c, b.sheet) : []; if (b.sheet && !old.length) return json({ ok: false, error: 'not_found' }, 404);
  const rk = 'marks:' + c.u.id; if (await rateLimited(env, rk, 300, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, rk);
  if (b.action === 'remove') {
    if (!old.length) return json({ ok: false, error: 'not_found' }, 404); const ids = JSON.stringify(old.map((e) => e.id));   // a message about a sheet without marks left is no longer shown
    await env.DB.prepare('DELETE FROM exam_marks WHERE exam_id IN (SELECT value FROM json_each(?))').bind(ids).run(); await env.DB.prepare('DELETE FROM exams WHERE id IN (SELECT value FROM json_each(?))').bind(ids).run(); return json({ ok: true });
  }
  if (b.action !== 'save') return json({ ok: false, error: 'bad_action' }, 400);
  const key = old.length ? old[0].class_key : String(b.key || ''); if (!c.ctx.mine.has(key)) return json({ ok: false, error: 'forbidden' }, 403);
  const title = cleanText(b.title, 60); if (!title) return json({ ok: false, error: 'bad_text' }, 400);
  const kind = b.kind === 'grade' ? 'grade' : 'number'; const max = kind === 'grade' ? 100 : parseInt(b.max, 10); if (!(max >= 1 && max <= 1000)) return json({ ok: false, error: 'bad_max' }, 400);
  const className = c.ctx.names[key] || key; const known = new Set([className]); ((await env.DB.prepare('SELECT name FROM class_subjects WHERE listing_id = ? AND class_key = ?').bind(c.row.id, c.ctx.parentOf[key] || key).all()).results || []).forEach((x) => known.add(x.name));   // a class without subjects (Chess) is its own subject
  const active = ((await env.DB.prepare("SELECT email FROM class_students WHERE listing_id = ? AND class_key = ? AND status = 'active'").bind(c.row.id, key).all()).results || []).map((x) => x.email);
  const have = {}; if (old.length) (await marksOf(env, old)).forEach((m) => { (have[m.exam_id] = have[m.exam_id] || {})[m.email] = m; });
  const now = Date.now(); const sheet = old.length ? old[0].sheet : crypto.randomUUID(); const date = validDay(b.date); const exams = [], put = [], del = [], told = {}; const bySub = Object.fromEntries(old.map((e) => [e.subject, e]));
  const inc = {}; for (const s of (Array.isArray(b.subjects) ? b.subjects : []).slice(0, 40)) { const n = cleanText(s && s.name, 40); if (n) inc[n] = Array.isArray(s.marks) ? s.marks.slice(0, 600) : []; }
  for (const name of new Set([...Object.keys(bySub), ...Object.keys(inc)])) {
    const e = bySub[name]; if (!e && (!known.has(name) || !(c.ctx.teaches(key, name) || (name === className && c.ctx.full.has(key))))) return json({ ok: false, error: 'forbidden', subject: name }, 403);
    const h = (e && have[e.id]) || {}; const allowed = new Set([...active, ...Object.keys(h)]); const final = {}; for (const m in h) final[m] = h[m].score; const id = e ? e.id : crypto.randomUUID(); const changed = [];
    for (const m of inc[name] || []) {
      const email = String((m && m.email) || '').toLowerCase(); if (!allowed.has(email)) return json({ ok: false, error: 'not_student' }, 400);
      const score = cleanScore(m.score, kind, max); if (score === null) return json({ ok: false, error: 'bad_score', email, subject: name }, 400); const note = cleanText(m.note, 200), o = h[email];
      if (!score) { if (o) { del.push({ x: id, e: email }); delete final[email]; } continue; }
      if (!o || o.score !== score) changed.push(email); if (!o || o.score !== score || o.note !== note) put.push({ x: id, e: email, s: score, n: note }); final[email] = score;
    }
    for (const m in final) if (cleanScore(final[m], kind, max) === null) return json({ ok: false, error: 'bad_score', email: m, subject: name }, 400);
    const any = Object.keys(final).length > 0; if (!e && !any) continue;
    const wasSent = !!e && e.status === 'sent'; const send = !wasSent && b.send === true && any;
    exams.push({ i: id, s: name, st: send || wasSent ? 'sent' : 'draft', sa: send ? now : e ? e.sent_at : 0, ca: e ? e.created_at : now });
    for (const m of send ? Object.keys(final) : wasSent ? changed : []) (told[m] = told[m] || []).push(`${name} ${final[m]}${kind === 'number' ? ' / ' + max : ''}`);
  }
  if (!exams.length || (b.send === true && !exams.some((e) => e.st === 'sent'))) return json({ ok: false, error: 'no_marks' }, 400);
  await env.DB.prepare("INSERT INTO exams (id, listing_id, class_key, class_name, sheet, subject, title, kind, max_score, exam_date, status, author_email, created_at, sent_at) SELECT json_extract(value, '$.i'), ?1, ?2, ?3, ?4, json_extract(value, '$.s'), ?5, ?6, ?7, ?8, json_extract(value, '$.st'), ?9, json_extract(value, '$.ca'), json_extract(value, '$.sa') FROM json_each(?10) WHERE true ON CONFLICT (id) DO UPDATE SET title = excluded.title, kind = excluded.kind, max_score = excluded.max_score, exam_date = excluded.exam_date, status = excluded.status, sent_at = excluded.sent_at").bind(c.row.id, key, className, sheet, title, kind, max, date, c.me, JSON.stringify(exams)).run();
  if (put.length) await env.DB.prepare("INSERT INTO exam_marks (exam_id, email, score, note, created_at, updated_at) SELECT json_extract(value, '$.x'), json_extract(value, '$.e'), json_extract(value, '$.s'), json_extract(value, '$.n'), ?1, ?1 FROM json_each(?2) WHERE true ON CONFLICT (exam_id, email) DO UPDATE SET score = excluded.score, note = excluded.note, updated_at = excluded.updated_at").bind(now, JSON.stringify(put)).run();
  if (del.length) await env.DB.prepare("DELETE FROM exam_marks WHERE EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value, '$.x') = exam_marks.exam_id AND json_extract(j.value, '$.e') = exam_marks.email)").bind(JSON.stringify(del)).run();
  const students = Object.keys(told);
  if (students.length) {
    const gs = (await env.DB.prepare('SELECT lower(c.email) AS child, lower(g.email) AS g FROM guardians x JOIN users c ON c.id = x.child_id JOIN users g ON g.id = x.guardian_id WHERE lower(c.email) IN (SELECT value FROM json_each(?))').bind(JSON.stringify(students)).all()).results || []; const msgs = [];
    for (const m of students) for (const to of [...(isChildMail(m) ? [] : [m]), ...gs.filter((x) => x.child === m).map((x) => x.g)]) if (to !== c.me) msgs.push({ i: crypto.randomUUID(), p: pairOf(c.me, to), b: `${title}: ${told[m].join(', ')}`.slice(0, 900), e: m });
    if (msgs.length) await env.DB.prepare("INSERT INTO dm_messages (id, listing_id, pair, sender_email, sender_name, body, image, created_at, exam_id, student_email) SELECT json_extract(value, '$.i'), ?1, json_extract(value, '$.p'), ?2, ?3, json_extract(value, '$.b'), '', ?4, ?5, json_extract(value, '$.e') FROM json_each(?6)").bind(c.row.id, c.me, c.u.name, now, sheet, JSON.stringify(msgs)).run();
  }
  return json({ ok: true, sheet, told: students.length });
}
