import { json, userFromSession, isLibrarian, libView, canDownloadBooks } from '../../../src/lib.js';
const LEVEL = { preschool: ['preschool', 'kg'], primary: ['g1', 'g2', 'g3', 'g4'], middle: ['g5', 'g6', 'g7', 'g8'], high: ['g9', 'g10', 'g11', 'g12'], college: ['uni'], university: ['uni'] };
// GET -> every published book (no files) and, for someone signed in, the topics that fit them: their classes, their children's classes, their level and interests.
export async function onRequestGet({ request, env }) {
  const u = await userFromSession(request, env); const admin = !!u && isLibrarian(env, u);
  const r = await env.DB.prepare(`SELECT id, section, topic, topics, cover_v, subject, title, author, about, lang, permission, proof, link, pages, size, status, created_at, cover != '' AS hc FROM library_books ${admin ? '' : "WHERE status = 'live'"} ORDER BY created_at DESC LIMIT 1000`).all();
  const topics = new Set();
  if (u) {
    const e = String(u.email).toLowerCase(); const kids = (await env.DB.prepare('SELECT lower(c.email) AS e, c.study_level AS l FROM guardians g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = ?').bind(u.id).all()).results || [];
    const c = await env.DB.prepare("SELECT s.class_key AS k, c.parent AS p FROM class_students s LEFT JOIN classes c ON c.listing_id = s.listing_id AND c.key = s.class_key WHERE s.status = 'active' AND s.email IN (SELECT value FROM json_each(?1)) UNION SELECT t.class_key, c.parent FROM class_staff t LEFT JOIN classes c ON c.listing_id = t.listing_id AND c.key = t.class_key WHERE t.email = ?2").bind(JSON.stringify([e, ...kids.map((x) => x.e)]), e).all();
    const exact = (c.results || []).map((x) => x.p || x.k).map((k) => (/^\d{1,2}$/.test(k) ? 'g' + k : k)); exact.forEach((k) => topics.add(k));
    if (!exact.some((k) => /^(g\d|kg|preschool)/.test(k))) for (const l of [u.study_level, ...kids.map((x) => x.l)]) (LEVEL[l] || []).forEach((k) => topics.add(k));
    String(u.interests || '').toLowerCase().split(',').forEach((x) => topics.add(x.trim()));
  }
  return json({ ok: true, books: (r.results || []).map(libView), topics: [...topics].filter(Boolean), canPost: admin, canDownload: canDownloadBooks(env, u) }, 200, { 'Cache-Control': 'no-store' });
}
