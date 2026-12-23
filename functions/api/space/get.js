import { json, userFromSession, listingView, spaceAccess, classCtx, parseAud, audVisible, isLead, isStaffRole, dmPartners, dmUnread, AD_ID } from '../../../src/lib.js';
// GET ?id=  -> the whole school space for someone who belongs to it (owner, teacher or student).
// Everyone only gets what their role allows: the owner everything, a teacher their assigned classes, a student the classes they joined.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const acc = await spaceAccess(env, u, row); if (!acc) return json({ ok: false, error: 'not_found' }, 404);
  const role = acc.role; const staff = isStaffRole(role); const lead = isLead(role); const me = String(u.email).toLowerCase();
  const out = { ok: true, role, muted: false, listing: listingView(row), approved: row.status === 'approved', unread: 0, announcements: [], schedule: [], staff: [], classes: [], pending: [], timetable: [], studentTotal: 0 };
  if (!lead) { delete out.listing.checks; delete out.listing.note; delete out.listing.ownerEmail; }
  const mm = await env.DB.prepare('SELECT muted FROM listing_members WHERE listing_id = ? AND email = ?').bind(id, me).first(); out.muted = !!(mm && mm.muted);
  if (row.status !== 'approved' || role === 'pending' || role === 'rejected') return json(out, 200, { 'Cache-Control': 'no-store' });
  const ctx = await classCtx(env, row, u, role);
  // people: owner and teachers
  const mrows = await env.DB.prepare("SELECT m.email, m.role, m.status, u.name, u.avatar FROM listing_members m LEFT JOIN users u ON lower(u.email) = m.email WHERE m.listing_id = ? ORDER BY m.created_at ASC LIMIT 600").bind(id).all();
  const owner = await env.DB.prepare('SELECT name, avatar FROM users WHERE lower(email) = ?').bind(String(row.owner_email || '').toLowerCase()).first();
  out.staff.push({ email: staff ? String(row.owner_email || '').toLowerCase() : '', name: (owner && owner.name) || row.owner_name || 'Owner', role: 'owner' });
  const nameOf = {}; const teachers = [];
  for (const m of mrows.results || []) { nameOf[m.email] = m.name || m.email.split('@')[0]; if (m.role !== 'student' && m.status === 'active') { out.staff.push({ email: staff ? m.email : '', name: nameOf[m.email], role: m.role }); teachers.push(m.email); } if (m.role === 'student' && m.status === 'active') out.studentTotal++; }
  // classes
  const ct = await env.DB.prepare('SELECT class_key, email FROM class_teachers WHERE listing_id = ?').bind(id).all();
  const cs = await env.DB.prepare('SELECT class_key, email, status FROM class_students WHERE listing_id = ? LIMIT 3000').bind(id).all();
  const need = new Set((cs.results || []).map((x) => x.email)); const nm = await env.DB.prepare('SELECT lower(email) AS e, name FROM users WHERE lower(email) IN (SELECT email FROM class_students WHERE listing_id = ?)').bind(id).all(); (nm.results || []).forEach((x) => { nameOf[x.e] = x.name; });
  const myStates = {}; (cs.results || []).forEach((x) => { if (x.email === me) myStates[x.class_key] = x.status; });
  for (const c of ctx.classes) {
    const tchs = (ct.results || []).filter((x) => x.class_key === c.key).map((x) => ({ email: staff ? x.email : '', name: nameOf[x.email] || x.email.split('@')[0] }));
    const studs = (cs.results || []).filter((x) => x.class_key === c.key);
    const active = studs.filter((x) => x.status === 'active');
    const item = { key: c.key, name: c.name, studentCount: active.length, teachers: tchs, mine: ctx.mine.has(c.key), state: role === 'student' ? (myStates[c.key] === 'active' ? 'member' : myStates[c.key] === 'pending' ? 'pending' : myStates[c.key] === 'rejected' ? 'rejected' : 'none') : 'staff', students: [] };
    if (staff && ctx.mine.has(c.key)) {
      item.students = active.map((x) => ({ email: x.email, name: nameOf[x.email] || x.email.split('@')[0] }));
      studs.filter((x) => x.status === 'pending').forEach((x) => out.pending.push({ email: x.email, name: nameOf[x.email] || x.email.split('@')[0], classKey: c.key, className: c.name }));
    }
    if (role === 'manager' && !ctx.mine.has(c.key)) continue;   // a teacher only sees their own classes
    out.classes.push(item);
  }
  out.teachersAll = lead ? out.staff.filter((s) => s.role === 'manager') : [];
  // announcements and events: only those sent to this person's classes (or the whole school)
  const a = await env.DB.prepare('SELECT id, author_name, author_email, title, body, grade, audience, image, created_at FROM announcements WHERE listing_id = ? ORDER BY created_at DESC LIMIT 60').bind(id).all();
  const c = await env.DB.prepare('SELECT announcement_id, id, parent_id, author_name, author_email, body, image, created_at FROM ann_comments WHERE listing_id = ? ORDER BY created_at ASC LIMIT 800').bind(id).all();
  const byAnn = {}; for (const x of c.results || []) (byAnn[x.announcement_id] = byAnn[x.announcement_id] || []).push({ id: x.id, parentId: x.parent_id || '', author: x.author_name, mine: x.author_email === me, body: x.body, image: x.image || '', createdAt: x.created_at });
  const audOf = (r) => { const v = parseAud(r.audience); return v.length ? v : ['*']; };
  out.announcements = (a.results || []).filter((r) => audVisible(audOf(r), role, ctx.mine) || r.author_email === me).map((r) => { const aud = audOf(r); return { id: r.id, author: r.author_name, mine: r.author_email === me, title: r.title, body: r.body, audience: aud, audienceNames: aud.includes('*') ? [] : aud.map((k) => ctx.names[k] || k), whole: aud.includes('*'), image: r.image || '', createdAt: r.created_at, comments: byAnn[r.id] || [], canDelete: lead || (role === 'manager' && (r.author_email === me || (!aud.includes('*') && aud.every((k) => ctx.mine.has(k))))) }; });
  const s = await env.DB.prepare('SELECT id, day, start_time, title, note, event_date, grade, audience FROM schedule_items WHERE listing_id = ? ORDER BY event_date ASC, start_time ASC LIMIT 300').bind(id).all();
  out.schedule = (s.results || []).filter((r) => audVisible(audOf(r), role, ctx.mine)).map((r) => { const aud = audOf(r); return { id: r.id, day: r.day, time: r.start_time, title: r.title, note: r.note, date: r.event_date || '', audience: aud, audienceNames: aud.includes('*') ? [] : aud.map((k) => ctx.names[k] || k), whole: aud.includes('*'), canDelete: lead || (role === 'manager' && !aud.includes('*') && aud.every((k) => ctx.mine.has(k))) }; });
  const tt = await env.DB.prepare('SELECT id, class_key, weekday, start_time, end_time, title, note FROM timetable WHERE listing_id = ? ORDER BY weekday ASC, start_time ASC LIMIT 400').bind(id).all();
  out.timetable = (tt.results || []).filter((r) => ctx.mine.has(r.class_key)).map((r) => ({ id: r.id, key: r.class_key, className: ctx.names[r.class_key] || r.class_key, weekday: r.weekday, start: r.start_time, end: r.end_time || '', title: r.title, note: r.note || '', canDelete: staff && ctx.mine.has(r.class_key) }));
  const un = await dmUnread(env, id, me); if (Object.keys(un).length) { const ps = await dmPartners(env, row, u, role); for (const e in un) if (ps.has(e)) out.unread += un[e]; }
  return json(out, 200, { 'Cache-Control': 'no-store' });
}
