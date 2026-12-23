import { json, readJson, userFromSession, spaceAccess, isStaffRole, isLead, classCtx, sameOrigin, rateLimited, noteEvent, cleanText, validDay, pairOf, AD_ID } from '../../../src/lib.js';
// Exam marks inside a school.
// GET ?id=         staff: the exams of the classes they run. Student: their OWN marks from exams that were sent, nothing else.
// GET ?id=&exam=   staff: one exam with every student's mark
// POST { id, action: 'save', exam?, key, subject, title, kind, max, date, marks: [{ email, score, note }], send }
//      A draft is invisible to students. send = true shows it and writes each student an automatic message. After that every save is live, and a changed mark sends a new message.
// POST { id, action: 'remove', exam }   deletes the exam, its marks and its automatic messages
// Many students are written with ONE statement (json_each), never a loop of queries.
async function open(request, env, id) {
  const u = await userFromSession(request, env); if (!u) return { err: json({ ok: false, error: 'signin' }, 401) };
  if (!AD_ID.test(String(id || ''))) return { err: json({ ok: false, error: 'bad_request' }, 400) };
  const row = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").bind(id).first(); if (!row) return { err: json({ ok: false, error: 'not_found' }, 404) };
  const acc = await spaceAccess(env, u, row); if (!acc || !(isStaffRole(acc.role) || acc.role === 'student')) return { err: json({ ok: false, error: 'forbidden' }, 403) };
  return { u, row, role: acc.role, me: String(u.email).toLowerCase(), staff: isStaffRole(acc.role), ctx: await classCtx(env, row, u, acc.role) };
}
const view = (e) => ({ id: e.id, key: e.class_key, className: e.class_name, subject: e.subject, title: e.title, kind: e.kind, max: e.max_score, date: e.exam_date, status: e.status });
const runs = (c, e) => isLead(c.role) || c.ctx.mine.has(e.class_key);
const getExam = async (env, c, id) => { const e = await env.DB.prepare('SELECT * FROM exams WHERE id = ? AND listing_id = ?').bind(String(id || ''), c.row.id).first(); return e && runs(c, e) ? e : null; };
const nostore = { 'Cache-Control': 'no-store' };

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams; const c = await open(request, env, q.get('id')); if (c.err) return c.err;
  if (!c.staff) {
    const r = await env.DB.prepare("SELECT e.*, m.score, m.note, m.created_at AS mc, m.updated_at AS mu FROM exam_marks m JOIN exams e ON e.id = m.exam_id WHERE e.listing_id = ? AND e.status = 'sent' AND m.email = ? ORDER BY CASE WHEN e.exam_date = '' THEN date(e.created_at / 1000, 'unixepoch') ELSE e.exam_date END DESC, e.created_at DESC LIMIT 300").bind(c.row.id, c.me).all();
    return json({ ok: true, marks: (r.results || []).map((e) => ({ ...view(e), score: e.score, note: e.note, updated: e.mu > e.sent_at && e.mu > e.mc })) }, 200, nostore);
  }
  if (q.get('exam')) {
    const e = await getExam(env, c, q.get('exam')); if (!e) return json({ ok: false, error: 'not_found' }, 404);
    const r = await env.DB.prepare('SELECT m.email, m.score, m.note, u.name FROM exam_marks m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.exam_id = ?').bind(e.id).all();
    return json({ ok: true, exam: view(e), marks: (r.results || []).map((x) => ({ email: x.email, name: x.name || x.email.split('@')[0], score: x.score, note: x.note })) }, 200, nostore);
  }
  const r = await env.DB.prepare('SELECT e.*, (SELECT COUNT(*) FROM exam_marks m WHERE m.exam_id = e.id) AS n FROM exams e WHERE e.listing_id = ? ORDER BY e.created_at DESC LIMIT 300').bind(c.row.id).all();
  return json({ ok: true, exams: (r.results || []).filter((e) => runs(c, e)).map((e) => ({ ...view(e), count: e.n })) }, 200, nostore);
}

function cleanScore(v, kind, max) {
  const s = String(v == null ? '' : v).trim(); if (!s) return '';
  if (kind === 'grade') return /^[A-Za-z0-9][A-Za-z0-9+\-*]{0,3}$/.test(s) ? s.toUpperCase() : null;
  return /^\d{1,4}(\.\d)?$/.test(s) && Number(s) <= max ? String(Number(s)) : null;
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 200000); if (!b) return json({ ok: false, error: 'bad_request' }, 400);
  const c = await open(request, env, b.id); if (c.err) return c.err; if (!c.staff) return json({ ok: false, error: 'forbidden' }, 403);
  const old = b.exam ? await getExam(env, c, b.exam) : null; if (b.exam && !old) return json({ ok: false, error: 'not_found' }, 404);
  const rk = 'marks:' + c.u.id; if (await rateLimited(env, rk, 300, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, rk);
  if (b.action === 'remove') {
    if (!old) return json({ ok: false, error: 'not_found' }, 404);
    await env.DB.prepare('DELETE FROM dm_messages WHERE listing_id = ? AND exam_id = ?').bind(c.row.id, old.id).run(); await env.DB.prepare('DELETE FROM exam_marks WHERE exam_id = ?').bind(old.id).run(); await env.DB.prepare('DELETE FROM exams WHERE id = ?').bind(old.id).run();
    return json({ ok: true });
  }
  if (b.action !== 'save') return json({ ok: false, error: 'bad_action' }, 400);
  const key = old ? old.class_key : String(b.key || ''); if (!old && !c.ctx.mine.has(key)) return json({ ok: false, error: 'forbidden' }, 403);
  const subject = cleanText(b.subject, 40), title = cleanText(b.title, 60); if (!subject || !title) return json({ ok: false, error: 'bad_text' }, 400);
  const kind = b.kind === 'grade' ? 'grade' : 'number'; const max = kind === 'grade' ? 100 : parseInt(b.max, 10); if (!(max >= 1 && max <= 1000)) return json({ ok: false, error: 'bad_max' }, 400);
  const have = {}; if (old) ((await env.DB.prepare('SELECT email, score, note FROM exam_marks WHERE exam_id = ?').bind(old.id).all()).results || []).forEach((x) => { have[x.email] = x; });
  const allowed = new Set(Object.keys(have)); ((await env.DB.prepare("SELECT email FROM class_students WHERE listing_id = ? AND class_key = ? AND status = 'active'").bind(c.row.id, key).all()).results || []).forEach((x) => allowed.add(x.email));
  const put = [], del = [], final = {}; for (const e in have) final[e] = have[e].score;
  for (const m of (Array.isArray(b.marks) ? b.marks : []).slice(0, 600)) {
    const email = String((m && m.email) || '').toLowerCase(); if (!allowed.has(email)) return json({ ok: false, error: 'not_student' }, 400);
    const score = cleanScore(m.score, kind, max); if (score === null) return json({ ok: false, error: 'bad_score', email }, 400);
    const note = cleanText(m.note, 200); const h = have[email];
    if (!score) { if (h) { del.push(email); delete final[email]; } continue; }
    if (!h || h.score !== score || h.note !== note) put.push({ e: email, s: score, n: note, c: !h || h.score !== score ? 1 : 0 }); final[email] = score;
  }
  // every kept mark must still fit if the "out of" number or the kind was changed
  for (const e in final) if (cleanScore(final[e], kind, max) === null) return json({ ok: false, error: 'bad_score', email: e }, 400);
  const wasSent = !!old && old.status === 'sent'; const send = !wasSent && b.send === true; const now = Date.now();
  if (send && !Object.keys(final).length) return json({ ok: false, error: 'no_marks' }, 400);
  const id = old ? old.id : crypto.randomUUID(); const date = validDay(b.date);
  if (old) await env.DB.prepare('UPDATE exams SET subject = ?, title = ?, kind = ?, max_score = ?, exam_date = ?, status = ?, sent_at = ? WHERE id = ?').bind(subject, title, kind, max, date, send ? 'sent' : old.status, send ? now : old.sent_at, id).run();
  else await env.DB.prepare('INSERT INTO exams (id, listing_id, class_key, class_name, subject, title, kind, max_score, exam_date, status, author_email, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, c.row.id, key, c.ctx.names[key] || key, subject, title, kind, max, date, send ? 'sent' : 'draft', c.me, now, send ? now : 0).run();
  if (put.length) await env.DB.prepare("INSERT INTO exam_marks (exam_id, email, score, note, created_at, updated_at) SELECT ?1, json_extract(value, '$.e'), json_extract(value, '$.s'), json_extract(value, '$.n'), ?2, ?2 FROM json_each(?3) WHERE true ON CONFLICT (exam_id, email) DO UPDATE SET score = excluded.score, note = excluded.note, updated_at = excluded.updated_at").bind(id, now, JSON.stringify(put)).run();
  if (del.length) {
    await env.DB.prepare('DELETE FROM exam_marks WHERE exam_id = ? AND email IN (SELECT value FROM json_each(?))').bind(id, JSON.stringify(del)).run();
    if (wasSent) await env.DB.prepare("DELETE FROM dm_messages WHERE listing_id = ? AND exam_id = ? AND EXISTS (SELECT 1 FROM json_each(?) j WHERE instr('|' || pair || '|', '|' || j.value || '|') > 0)").bind(c.row.id, id, JSON.stringify(del)).run();
  }
  const tell = send ? Object.keys(final) : wasSent ? put.filter((x) => x.c).map((x) => x.e) : [];
  if (tell.length) {
    const msgs = tell.map((e) => ({ i: crypto.randomUUID(), p: pairOf(c.me, e), b: `${title}: ${final[e]}${kind === 'number' ? ' / ' + max : ''}` }));
    await env.DB.prepare("INSERT INTO dm_messages (id, listing_id, pair, sender_email, sender_name, body, image, created_at, exam_id) SELECT json_extract(value, '$.i'), ?1, json_extract(value, '$.p'), ?2, ?3, json_extract(value, '$.b'), '', ?4, ?5 FROM json_each(?6)").bind(c.row.id, c.me, c.u.name, now, id, JSON.stringify(msgs)).run();
  }
  return json({ ok: true, exam: id, told: tell.length, status: send || wasSent ? 'sent' : 'draft' });
}
