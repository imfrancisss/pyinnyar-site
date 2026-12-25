import { json, readJson, userFromSession, isLibrarian, sameOrigin, cleanText, httpUrl, dataImage, libView, LIBRARY, LIB_TOPICS, LIB_PART, LIB_MAX_FILE, LIB_MAX_ALL, AD_ID } from '../../../src/lib.js';
// Admins and the LIBRARY_EMAILS accounts only. POST { action: 'create'|'update', id?, ...fields, size?, pages?, cover? } | { action: 'part', id, n, data } | { action: 'publish'|'hide'|'delete', id }
// A new PDF: create -> part 0..n -> publish (refused until every piece is there). A book with a link is published at once.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401); if (!isLibrarian(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request, 1500000); if (!b) return json({ ok: false, error: 'bad_request' }, 400); const db = env.DB;
  const one = async (id) => libView(await db.prepare("SELECT *, cover != '' AS hc FROM library_books WHERE id = ?").bind(id).first());
  const old = b.action === 'create' ? null : AD_ID.test(String(b.id || '')) ? await db.prepare('SELECT id, size, link, status FROM library_books WHERE id = ?').bind(b.id).first() : null; if (b.action !== 'create' && !old) return json({ ok: false, error: 'not_found' }, 404);
  if (b.action === 'part') {
    const n = parseInt(b.n, 10), d = String(b.data || ''), last = Math.ceil(old.size / LIB_PART) - 1; if (old.status !== 'draft' || !(n >= 0 && n <= last) || !/^[A-Za-z0-9+/]+={0,2}$/.test(d)) return json({ ok: false, error: 'bad_part' }, 400);
    const bytes = Math.floor(d.length * 3 / 4) - (d.endsWith('==') ? 2 : d.endsWith('=') ? 1 : 0); if (bytes !== (n === last ? old.size - last * LIB_PART : LIB_PART) || (n === 0 && !atob(d.slice(0, 8)).startsWith('%PDF-'))) return json({ ok: false, error: 'bad_part' }, 400);
    await db.prepare('INSERT OR REPLACE INTO library_parts (book_id, n, data) VALUES (?, ?, ?)').bind(old.id, n, d).run(); return json({ ok: true });
  }
  if (b.action === 'delete') { await db.batch([db.prepare('DELETE FROM library_parts WHERE book_id = ?').bind(old.id), db.prepare('DELETE FROM library_books WHERE id = ?').bind(old.id)]); return json({ ok: true }); }
  if (b.action === 'hide' || b.action === 'publish') {
    if (b.action === 'publish' && !old.link) { const c = await db.prepare('SELECT COUNT(*) AS n FROM library_parts WHERE book_id = ?').bind(old.id).first(); if (!old.size || c.n !== Math.ceil(old.size / LIB_PART)) return json({ ok: false, error: 'not_complete' }, 409); }
    await db.prepare('UPDATE library_books SET status = ? WHERE id = ?').bind(b.action === 'hide' ? 'draft' : 'live', old.id).run(); return json({ ok: true, book: await one(old.id) });
  }
  if (b.action !== 'create' && b.action !== 'update') return json({ ok: false, error: 'bad_action' }, 400);
  const topics = [...new Set((Array.isArray(b.topics) ? b.topics : [b.topic]).map(String))].filter((x) => LIB_TOPICS.includes(x)).slice(0, 12);
  const f = { section: '', topic: topics[0] || '', topics: JSON.stringify(topics), subject: cleanText(b.subject, 40), title: cleanText(b.title, 120), author: cleanText(b.author, 120), about: cleanText(b.about, 600), lang: cleanText(b.lang, 20), permission: ['own', 'written', 'open', 'link'].includes(b.permission) ? b.permission : '', proof: cleanText(b.proof, 200) };
  if (!f.title) return json({ ok: false, error: 'bad_title' }, 400); if (!topics.length) return json({ ok: false, error: 'bad_topic' }, 400);
  f.section = Object.keys(LIBRARY).find((k) => LIBRARY[k].includes(f.topic));
  const cover = b.cover ? dataImage(b.cover, 400000) : ''; if (cover === null) return json({ ok: false, error: 'bad_image' }, 400);
  if (!f.author) return json({ ok: false, error: 'bad_author' }, 400);
  if (!f.permission || (f.permission !== 'own' && f.permission !== 'link' && !f.proof)) return json({ ok: false, error: 'bad_permission' }, 400);
  if (b.action === 'update') { if (cover) { f.cover = cover; f.cover_v = Date.now(); } const k = Object.keys(f); await db.prepare(`UPDATE library_books SET ${k.map((x) => x + ' = ?').join(', ')} WHERE id = ?`).bind(...k.map((x) => f[x]), old.id).run(); return json({ ok: true, book: await one(old.id) }); }
  const link = f.permission === 'link' ? httpUrl(b.link) : ''; if (f.permission === 'link' && !link) return json({ ok: false, error: 'bad_link' }, 400);
  const size = link ? 0 : parseInt(b.size, 10); if (!link && !(size > 100 && size <= LIB_MAX_FILE)) return json({ ok: false, error: 'too_big' }, 400);
  if (size && ((await db.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM library_books').first()).n + size) > LIB_MAX_ALL) return json({ ok: false, error: 'library_full' }, 400);
  const id = crypto.randomUUID();
  const row = { id, ...f, link, pages: Math.max(0, Math.min(5000, parseInt(b.pages, 10) || 0)), size, cover, cover_v: Date.now(), status: link ? 'live' : 'draft', created_at: Date.now() }; const k = Object.keys(row);
  await db.prepare(`INSERT INTO library_books (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).bind(...k.map((x) => row[x])).run();
  return json({ ok: true, book: await one(id), part: LIB_PART });
}
