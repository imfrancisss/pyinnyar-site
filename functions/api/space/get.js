import { jsonIfNew, LROW, json, userFromSession, listingView, spaceAccess, classCtx, CLASS_SQL, parseAud, audVisible, isLead, isStaffRole, dmPartners, dmUnread, actingAs, teacherPlan, AD_ID } from '../../../src/lib.js';
// GET ?id=&as=  (as = a child this person is guardian of) -> the whole school space for someone who belongs to it (owner, teacher or student).
// Everyone only gets what their role allows: the owner everything, a teacher their assigned classes, a student the classes they joined.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const sp = new URL(request.url).searchParams; const id = sp.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  // The database is far from Myanmar, so everything that only needs the school's id is asked in ONE trip. Who may see what is decided below, before anything is sent.
  const NEED = {
    mrows: env.DB.prepare("SELECT m.email, m.role, m.status, m.grade, m.muted, u.id AS uid, u.name, u.avatar FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.listing_id = ? ORDER BY m.created_at ASC LIMIT 600").bind(id),
    apps: env.DB.prepare('SELECT a.email, a.data FROM applications a JOIN listing_members m ON m.listing_id = a.listing_id AND m.email = a.email WHERE a.listing_id = ? LIMIT 600').bind(id),
    ct: env.DB.prepare('SELECT class_key, email FROM class_teachers WHERE listing_id = ?').bind(id),
    cs: env.DB.prepare('SELECT class_key, email, status FROM class_students WHERE listing_id = ? LIMIT 3000').bind(id),
    sub: env.DB.prepare('SELECT class_key, name FROM class_subjects WHERE listing_id = ? ORDER BY created_at ASC, name ASC').bind(id),
    st: env.DB.prepare('SELECT class_key, subject, email FROM subject_teachers WHERE listing_id = ?').bind(id),
    sk: env.DB.prepare('SELECT class_key, subject, email FROM subject_skips WHERE listing_id = ?').bind(id),
    nm: env.DB.prepare('SELECT lower(email) AS e, name FROM users WHERE lower(email) IN (SELECT email FROM class_students WHERE listing_id = ?)').bind(id),
    a: env.DB.prepare('SELECT id, author_name, author_email, title, body, grade, audience, length(image) > 0 AS pic, created_at FROM announcements WHERE listing_id = ? ORDER BY created_at DESC LIMIT 60').bind(id),
    c: env.DB.prepare('SELECT announcement_id, id, parent_id, author_name, author_email, body, length(image) > 0 AS pic, created_at FROM ann_comments WHERE listing_id = ? ORDER BY created_at ASC LIMIT 800').bind(id),
    s: env.DB.prepare('SELECT id, day, start_time, title, note, event_date, grade, audience FROM schedule_items WHERE listing_id = ? ORDER BY event_date ASC, start_time ASC LIMIT 300').bind(id),
    tt: env.DB.prepare('SELECT id, class_key, weekday, on_date, start_time, end_time, title, note, mode FROM timetable WHERE listing_id = ?1 AND (length(on_date) = 0 OR on_date >= ?2) ORDER BY weekday ASC, start_time ASC LIMIT 2000').bind(id, new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)),
    owner: env.DB.prepare('SELECT name, avatar FROM users WHERE lower(email) = (SELECT lower(owner_email) FROM listings WHERE id = ?)').bind(id),
    classes: env.DB.prepare(CLASS_SQL).bind(id),
  };
  const keys = Object.keys(NEED);
  const [first, who, un] = await Promise.all([env.DB.batch([env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ?`).bind(id), ...keys.map((k) => NEED[k])]), actingAs(env, u, sp.get('as')), dmUnread(env, id, String(u.email).toLowerCase())]);
  const row = (first[0].results || [])[0]; if (!row) return json({ ok: false, error: 'not_found' }, 404); const R = Object.fromEntries(keys.map((k, i) => [k, first[i + 1]]));
   if (!who) return json({ ok: false, error: 'not_found' }, 404); const p = who.user;   // p = the person whose place this is (yourself, or your child)
  const acc = await spaceAccess(env, p, row); if (!acc || (who.guardian && isStaffRole(acc.role))) return json({ ok: false, error: 'not_found' }, 404);
  const role = acc.role; const staff = isStaffRole(role); const lead = isLead(role); const me = String(p.email).toLowerCase();
  const out = { ok: true, role, guardian: !!who.guardian, childName: who.guardian ? p.name : '', wants: acc.member && acc.member.role === 'manager' ? 'teacher' : 'student', pendingTeachers: [], muted: false, listing: listingView(row), approved: row.status === 'approved', unread: 0, announcements: [], schedule: [], staff: [], classes: [], pending: [], timetable: [], studentTotal: 0 };
  if (!lead) { delete out.listing.checks; delete out.listing.note; delete out.listing.ownerEmail; }
  const mm = (R.mrows.results || []).find((m) => m.email === me); out.muted = !!(mm && mm.muted);
  if (row.status !== 'approved' || role === 'pending' || role === 'rejected') return json(out, 200, { 'Cache-Control': 'no-store' });
  const ctx = await classCtx(env, row, p, role, R.classes);
  // people: owner and teachers
  const mrows = R.mrows;
  const owner = (R.owner.results || [])[0];
  out.staff.push({ email: staff ? String(row.owner_email || '').toLowerCase() : '', name: (owner && owner.name) || row.owner_name || 'Owner', role: 'owner' });
  const apps = {}; if (staff) ((R.apps).results || []).forEach((x) => { try { apps[x.email] = JSON.parse(x.data); } catch (e) {} });
  const nameOf = {}; const teachers = [];
  for (const m of mrows.results || []) { nameOf[m.email] = m.name || m.email.split('@')[0]; if (role === 'owner' && m.role === 'manager' && m.status === 'pending') out.pendingTeachers.push({ email: m.email, id: m.uid || '', name: nameOf[m.email], wants: m.grade || '', app: apps[m.email] || null });
    if ((m.role === 'manager' || m.role === 'secretary') && m.status === 'active') { out.staff.push({ email: staff ? m.email : '', name: nameOf[m.email], role: m.role }); teachers.push(m.email); } if (m.role === 'student' && m.status === 'active') out.studentTotal++; }
  // classes
  const ct = R.ct;
  const cs = R.cs;
  const sub = (R.sub).results || []; const st = (R.st).results || []; const sk = (R.sk).results || [];
  const need = new Set((cs.results || []).map((x) => x.email)); const nm = R.nm; (nm.results || []).forEach((x) => { nameOf[x.e] = x.name; });
  const myStates = {}; (cs.results || []).forEach((x) => { if (x.email === me) myStates[x.class_key] = x.status; });
  for (const p of out.pendingTeachers) p.plan = teacherPlan(p.app, ctx.classes, sub).map((x) => ({ name: x.name, subjects: x.subjects }));
  for (const c of ctx.classes) {
    const tchs = (ct.results || []).filter((x) => x.class_key === c.key).map((x) => ({ email: staff ? x.email : '', name: nameOf[x.email] || x.email.split('@')[0] }));
    const par = c.parent; const studs = (cs.results || []).filter((x) => x.class_key === c.key);
    const active = studs.filter((x) => x.status === 'active');
    const item = { key: c.key, name: c.name, parent: par, label: c.label, studentCount: active.length, teachers: tchs, mine: ctx.mine.has(c.key), state: role === 'student' ? (myStates[c.key] === 'active' ? 'member' : myStates[c.key] === 'pending' ? 'pending' : myStates[c.key] === 'rejected' ? 'rejected' : 'none') : 'staff', students: [],
      full: ctx.full.has(c.key), subjects: sub.filter((x) => x.class_key === (par || c.key)).map((x) => ({ name: x.name, teaches: staff && ctx.teaches(c.key, x.name), teachers: st.filter((y) => (y.class_key === c.key || (par && y.class_key === par)) && y.subject === x.name).map((y) => ({ all: !!par && y.class_key === par, email: staff ? y.email : '', name: nameOf[y.email] || y.email.split('@')[0] })), off: staff && ctx.mine.has(c.key) ? sk.filter((y) => (y.class_key === c.key || y.class_key === par) && y.subject === x.name).map((y) => y.email) : [], skip: role === 'student' && sk.some((y) => (y.class_key === c.key || y.class_key === par) && y.subject === x.name && y.email === me) })) };
    if (staff && ctx.mine.has(c.key)) {
      item.students = active.map((x) => ({ email: x.email, name: nameOf[x.email] || x.email.split('@')[0] }));
      studs.filter((x) => x.status === 'pending').forEach((x) => out.pending.push({ email: x.email, name: nameOf[x.email] || x.email.split('@')[0], classKey: c.key, className: c.name, app: apps[x.email] || null }));
    }
    if (role === 'student' && par && !ctx.mine.has(c.key)) continue;   // a student only sees their own section
    if (role === 'manager' && !ctx.mine.has(c.key)) continue;   // a teacher only sees their own classes
    out.classes.push(item);
  }
  out.teachersAll = lead ? out.staff.filter((s) => s.role === 'manager') : [];
  // announcements and events: only those sent to this person's classes (or the whole school)
  const a = R.a;
  const c = R.c;
  const pic = (k, x) => '/api/space/image?id=' + id + '&' + k + '=' + x + (who.guardian ? '&as=' + p.id : ''); const byAnn = {}; for (const x of c.results || []) (byAnn[x.announcement_id] = byAnn[x.announcement_id] || []).push({ id: x.id, parentId: x.parent_id || '', author: x.author_name, mine: x.author_email === me, body: x.body, image: x.pic ? pic('c', x.id) : '', createdAt: x.created_at });
  const audOf = (r) => { const v = parseAud(r.audience); return v.length ? v : ['*']; };
  out.announcements = (a.results || []).filter((r) => audVisible(audOf(r), role, ctx.see) || r.author_email === me).map((r) => { const aud = audOf(r); return { id: r.id, author: r.author_name, mine: r.author_email === me, title: r.title, body: r.body, audience: aud, audienceNames: aud.includes('*') ? [] : aud.map((k) => ctx.names[k] || k), whole: aud.includes('*'), image: r.pic ? pic('a', r.id) : '', createdAt: r.created_at, comments: byAnn[r.id] || [], canDelete: lead || (role === 'manager' && (r.author_email === me || (!aud.includes('*') && aud.every((k) => ctx.mine.has(k))))) }; });
  const s = R.s;
  out.schedule = (s.results || []).filter((r) => audVisible(audOf(r), role, ctx.see)).map((r) => { const aud = audOf(r); return { id: r.id, day: r.day, time: r.start_time, title: r.title, note: r.note, date: r.event_date || '', audience: aud, audienceNames: aud.includes('*') ? [] : aud.map((k) => ctx.names[k] || k), whole: aud.includes('*'), canDelete: lead || (role === 'manager' && !aud.includes('*') && aud.every((k) => ctx.mine.has(k))) }; });
  const tt = R.tt;
  out.timetable = (tt.results || []).filter((r) => ctx.see.has(r.class_key)).map((r) => ({ id: r.id, key: r.class_key, className: ctx.names[r.class_key] || r.class_key, weekday: r.weekday, date: r.on_date || '', start: r.start_time, end: r.end_time || '', title: r.title, note: r.note || '', mode: r.mode || '', canDelete: staff && ctx.mine.has(r.class_key) }));
  if (Object.keys(un).length) { const ps = await dmPartners(env, row, u, role, who.guardian ? p : null); for (const e in un) if (ps.has(e)) out.unread += un[e]; }
  return jsonIfNew(request, out);
}
