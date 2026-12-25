import { LROW, json, readJson, userFromSession, sameOrigin, classKey, rateLimited, noteEvent, actingAs, cleanText, STUDY_LEVELS, AD_ID } from '../../../src/lib.js';
const STYLES = ['explain', 'discuss', 'practice', 'group', 'single', 'games', 'tech', 'exam'], YEARS = ['0', '1', '3', '6', '10'];
const pick = (v, ok, max = 20) => (Array.isArray(v) ? [...new Set(v.map(String))] : []).filter((x) => ok.includes(x)).slice(0, max);
// What the form sent, cleaned. Class names are added by the server.
function cleanForm(a, teacher) {
  a = a && typeof a === 'object' ? a : {}; const out = { qualification: cleanText(a.qualification, 300), message: cleanText(a.message, 600) };
  if (!teacher) return { ...out, level: STUDY_LEVELS.includes(a.level) ? a.level : '' };
  return { ...out, subjects: [...new Set((Array.isArray(a.subjects) ? a.subjects : []).map((x) => cleanText(x, 40)).filter(Boolean))].slice(0, 20), years: YEARS.includes(String(a.years)) ? String(a.years) : '', styles: pick(a.styles, STYLES), method: cleanText(a.method, 600), days: pick(a.days, ['1', '2', '3', '4', '5', '6', '7']) };
}
// GET ?id= -> everything the application page needs in one answer; also works before signing in.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'bad_request' }, 400);
  const [ls, cs, su] = await env.DB.batch([
    env.DB.prepare("SELECT id, kind, name, city, details, owner_email, updated_at, logo != '' AS haslogo FROM listings WHERE id = ? AND status = 'approved'").bind(id),
    env.DB.prepare("SELECT key, name FROM classes WHERE listing_id = ? AND parent = '' ORDER BY created_at ASC, name ASC LIMIT 60").bind(id),
    env.DB.prepare('SELECT class_key, name FROM class_subjects WHERE listing_id = ? ORDER BY created_at ASC, name ASC').bind(id)]);
  const l = (ls.results || [])[0]; if (!l) return json({ ok: false, error: 'not_found' }, 404); let d = {}; try { d = JSON.parse(l.details || '{}'); } catch (e) {}
  const out = { ok: true, listing: { id: l.id, kind: l.kind, name: l.name, city: l.city, hasLogo: !!l.haslogo, v: l.updated_at }, classes: (cs.results || []).map((c) => ({ key: c.key, name: c.name, subjects: (su.results || []).filter((s) => s.class_key === c.key).map((s) => s.name) })), categories: ((l.kind === 'tuition' ? d.subjects : d.categories) || []).filter((k) => k !== 'general'), me: null, children: [] };
  const u = await userFromSession(request, env); if (!u) return json(out, 200, { 'Cache-Control': 'no-store' });
  const me = String(u.email).toLowerCase(); const [mm, ks] = await env.DB.batch([env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(id, me), env.DB.prepare("SELECT c.id, c.name, c.study_level, m.status FROM guardians g JOIN users c ON c.id = g.child_id LEFT JOIN listing_members m ON m.listing_id = ?1 AND m.email = lower(c.email) WHERE g.guardian_id = ?2").bind(id, u.id)]);
  const m = (mm.results || [])[0];
  out.me = { name: u.name, level: u.study_level || '', qualification: u.qualification || '', owner: me === l.owner_email, role: m ? m.role : '', status: m ? m.status : '' };
  out.children = (ks.results || []).map((c) => ({ id: c.id, name: c.name, level: c.study_level || '', status: c.status || '' })); return json(out, 200, { 'Cache-Control': 'no-store' });
}
// POST { id, keys: [class keys], application?: {...}, role?: 'student'|'teacher', as?: childId } -> any signed-in person asks to join an approved school.
// As a student (or, with `as`, for a child they are guardian of) the classes' teachers approve; as a teacher the owner approves.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const act = await actingAs(env, u, b.as); if (!act) return json({ ok: false, error: 'forbidden' }, 403);
  const teacher = b.role === 'teacher' && !act.guardian; const me = String(act.user.email).toLowerCase(); if (me === row.owner_email) return json({ ok: false, error: 'is_owner' }, 400);
  const key = 'enroll:' + u.id; if (await rateLimited(env, key, 40, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).map(classKey).filter(Boolean))].slice(0, 20); if (!keys.length && !teacher) return json({ ok: false, error: 'no_class' }, 400);
  const cs = (await env.DB.prepare("SELECT key, name FROM classes WHERE listing_id = ? AND parent = ''").bind(row.id).all()).results || []; const names = Object.fromEntries(cs.map((c) => [c.key, c.name])); if (keys.some((k) => !names[k])) return json({ ok: false, error: 'bad_class' }, 400);
  const mem = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, me).first(); const now = Date.now();
  const form = JSON.stringify({ ...cleanForm(b.application, teacher), keys, classes: keys.map((k) => names[k]) });
  const keep = () => env.DB.prepare('INSERT INTO applications (listing_id, email, role, data, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (listing_id, email) DO UPDATE SET role = excluded.role, data = excluded.data, created_at = excluded.created_at').bind(row.id, me, teacher ? 'teacher' : 'student', form, now).run();
  if (teacher) {
    // asks the owner to be let in as a teacher; `grade` keeps which classes they would like to teach
    if (mem && (mem.role !== 'manager' || mem.status === 'active')) return json({ ok: false, error: 'already_other_role' }, 409);
    await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?1, ?2, ?2, ?3, 'manager', 'pending', ?4) ON CONFLICT (listing_id, email) DO UPDATE SET status = 'pending', grade = excluded.grade").bind(row.id, me, now, keys.map((k) => names[k]).join(', ').slice(0, 200)).run();
    await keep(); return json({ ok: true, status: 'pending' });
  }
  if (mem && mem.role !== 'student') return json({ ok: false, error: 'already_other_role' }, 409);
  if (!mem) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'pending', '')").bind(row.id, me, String(u.email).toLowerCase(), now).run();
  else if (mem.status === 'rejected') await env.DB.prepare("UPDATE listing_members SET status = 'pending' WHERE listing_id = ? AND email = ?").bind(row.id, me).run();
  for (const k of keys) await env.DB.prepare("INSERT INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'pending', ?) ON CONFLICT (listing_id, class_key, email) DO UPDATE SET status = CASE WHEN class_students.status = 'active' THEN 'active' ELSE 'pending' END").bind(row.id, k, me, now).run();
  await keep(); return json({ ok: true, status: 'pending' });
}
