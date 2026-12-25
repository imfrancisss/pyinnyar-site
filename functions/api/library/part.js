import { AD_ID, userFromSession, isLibrarian } from '../../../src/lib.js';
// GET ?id=&n=  -> one piece (LIB_PART bytes) of a book.   GET ?id=&cover=1 -> its cover picture.
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams, id = q.get('id') || '', n = parseInt(q.get('n') || '0', 10), no = () => new Response('not found', { status: 404 }); if (!AD_ID.test(id) || !(n >= 0 && n < 200)) return no();
  const cover = q.get('cover') === '1';
  const r = await env.DB.prepare(cover ? 'SELECT status, cover AS data FROM library_books WHERE id = ?1 AND ?2 = 0' : 'SELECT b.status, p.data FROM library_parts p JOIN library_books b ON b.id = p.book_id WHERE p.book_id = ?1 AND p.n = ?2').bind(id, cover ? 0 : n).first(); if (!r || !r.data) return no();
  if (r.status !== 'live' && !isLibrarian(env, await userFromSession(request, env))) return no();
  const m = cover ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(r.data) : [0, 'application/octet-stream', r.data]; if (!m) return no();
  const s = atob(m[2]), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return new Response(out, { headers: { 'Content-Type': m[1], 'Cache-Control': r.status === 'live' ? 'public, max-age=604800' : 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
