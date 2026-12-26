import { jsonIfNew, json, userFromSession, LROWL, dmPartners } from '../../../src/lib.js';
// GET -> every school or tuition the signed-in person belongs to (owner, manager, teacher or student) and those of the children they are guardian of, as small cards.
const STU = "(SELECT COUNT(*) FROM listing_members s WHERE s.listing_id = l.id AND s.role = 'student' AND s.status = 'active') AS stu";
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const em = String(u.email).toLowerCase(), db = env.DB;
  const [own, mem, kids, un] = await db.batch([
    db.prepare(`SELECT ${LROWL}, ${STU}, (SELECT muted FROM listing_members m WHERE m.listing_id = l.id AND m.email = ?1) AS muted FROM listings l WHERE l.owner_email = ?1 OR l.user_id = ?2 ORDER BY l.created_at DESC LIMIT 50`).bind(em, u.id),
    db.prepare(`SELECT ${LROWL}, ${STU}, m.role AS mrole, m.status AS mstatus, m.muted AS muted, m.grade AS mgrade FROM listings l JOIN listing_members m ON m.listing_id = l.id WHERE m.email = ? AND l.status = 'approved' ORDER BY l.created_at DESC LIMIT 50`).bind(em),
    db.prepare(`SELECT ${LROWL}, ${STU}, m.status AS mstatus, m.muted AS muted, c.id AS cid, c.name AS cname, c.email AS cemail FROM guardians g JOIN users c ON c.id = g.child_id JOIN listing_members m ON m.email = lower(c.email) AND m.role = 'student' JOIN listings l ON l.id = m.listing_id WHERE g.guardian_id = ? AND l.status = 'approved' ORDER BY l.created_at DESC LIMIT 100`).bind(u.id),
    // unread messages from people who still belong to the school
    db.prepare("SELECT d.listing_id AS id, d.sender_email AS e, COUNT(*) AS n FROM dm_messages d JOIN listings l ON l.id = d.listing_id LEFT JOIN dm_reads r ON r.listing_id = d.listing_id AND r.pair = d.pair AND r.email = ?1 WHERE d.listing_id IN (SELECT listing_id FROM listing_members WHERE email = ?1 UNION SELECT id FROM listings WHERE owner_email = ?1 UNION SELECT m.listing_id FROM guardians g JOIN users c ON c.id = g.child_id JOIN listing_members m ON m.email = lower(c.email) WHERE g.guardian_id = ?2) AND d.sender_email != ?1 AND instr('|' || d.pair || '|', '|' || ?1 || '|') > 0 AND d.created_at > COALESCE(r.read_at, 0) AND (d.sender_email = l.owner_email OR EXISTS (SELECT 1 FROM listing_members x WHERE x.listing_id = d.listing_id AND x.email = d.sender_email AND x.status = 'active') OR EXISTS (SELECT 1 FROM users gu JOIN guardians g ON g.guardian_id = gu.id JOIN users c ON c.id = g.child_id JOIN listing_members x ON x.email = lower(c.email) AND x.listing_id = d.listing_id AND x.status = 'active' WHERE lower(gu.email) = d.sender_email)) GROUP BY d.listing_id, d.sender_email").bind(em, u.id)
  ]);
  const seen = new Set(), rows = [], st = (r) => (r.mstatus === 'pending' || r.mstatus === 'rejected' ? r.mstatus : r.status);
  for (const r of own.results || []) { seen.add(r.id); rows.push({ r, role: 'owner', status: r.status, grade: '' }); }
  for (const r of mem.results || []) if (!seen.has(r.id)) { seen.add(r.id); rows.push({ r, role: r.mrole, status: st(r), grade: r.mgrade }); }
  for (const r of kids.results || []) rows.push({ r, role: 'guardian', as: r.cid, childName: r.cname, childEmail: r.cemail, status: st(r), grade: '' });
  // Count only messages from people the Messages tab lists (dmPartners), so the number here never points at a chat that cannot be opened,
  // e.g. an old student who is now a teacher. Someone with two cards for one school sees each message once.
  const from = {}; for (const x of un.results || []) (from[x.id] = from[x.id] || {})[x.e] = x.n;
  const parts = await Promise.all(rows.map((x) => (from[x.r.id] && x.r.status === 'approved' && x.status !== 'pending' && x.status !== 'rejected' ? dmPartners(env, x.r, u, x.role === 'guardian' ? 'student' : x.role, x.role === 'guardian' ? { email: x.childEmail } : null) : null)));
  rows.forEach((x, i) => { x.n = 0; const f = from[x.r.id]; if (parts[i] && f) for (const e in f) if (parts[i].has(e)) { x.n += f[e]; delete f[e]; } });
  return jsonIfNew(request, { ok: true, schools: rows.map((x) => {
    let d = {}; try { d = JSON.parse(x.r.details || '{}'); } catch (e) {}
    return { as: x.as || '', childName: x.childName || '', id: x.r.id, kind: x.r.kind, name: x.r.name, city: x.r.city, role: x.role, status: x.status, muted: !!x.r.muted, grade: x.grade, students: x.r.stu || 0, type: d.type || '', levels: d.levels || [], hasLogo: !!x.r.haslogo, v: x.r.updated_at || 0, unread: x.n };
  }) });
}
