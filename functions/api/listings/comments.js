import { LROW, json, readJson, userFromSession, spaceRole, isLead, isAdmin, sameOrigin, cleanText, rateLimited, noteEvent, AD_ID } from '../../../src/lib.js';
// Public comments on a school's page. There are deliberately NO star ratings: a number can ruin a school's reputation.
// GET ?id=  -> every comment with the school's replies, and what the signed-in person may do
// POST { id, action: 'add', body }             any signed-in person
// POST { id, action: 'reply', to, body }       the owner or a manager answers a comment
// POST { id, action: 'remove', commentId }     the writer, the owner, a manager or an admin (a comment goes together with its replies)
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || ''; if (!AD_ID.test(id)) return json({ ok: false, error: 'not_found' }, 404);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const u = await userFromSession(request, env); const lead = isLead(u ? await spaceRole(env, u, row) : null); const mod = lead || isAdmin(env, u);
  const all = (await env.DB.prepare('SELECT id, user_id, author_name, author_role, parent_id, body, created_at FROM school_comments WHERE listing_id = ? ORDER BY created_at DESC LIMIT 300').bind(id).all()).results || [];
  const view = (x) => ({ id: x.id, name: x.author_name, role: x.author_role, body: x.body, createdAt: x.created_at, canDelete: !!u && (x.user_id === u.id || mod) });
  const replies = {}; all.filter((x) => x.parent_id).reverse().forEach((x) => { (replies[x.parent_id] = replies[x.parent_id] || []).push(view(x)); });
  return json({ ok: true, signedIn: !!u, canReply: lead, canEditProfile: lead, comments: all.filter((x) => !x.parent_id).slice(0, 100).map((x) => ({ ...view(x), replies: replies[x.id] || [] })) }, 200, { 'Cache-Control': 'no-store' });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const role = await spaceRole(env, u, row); const lead = isLead(role);
  if (b.action === 'remove') {
    const c = await env.DB.prepare('SELECT id, user_id FROM school_comments WHERE id = ? AND listing_id = ?').bind(String(b.commentId || ''), row.id).first(); if (!c) return json({ ok: false, error: 'not_found' }, 404);
    if (c.user_id !== u.id && !lead && !isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
    await env.DB.prepare('DELETE FROM school_comments WHERE id = ?1 OR parent_id = ?1').bind(c.id).run(); return json({ ok: true });
  }
  if (b.action !== 'add' && b.action !== 'reply') return json({ ok: false, error: 'bad_action' }, 400);
  const body = cleanText(b.body, 600); if (!body) return json({ ok: false, error: 'bad_text' }, 400); let parent = '';
  if (b.action === 'reply') {
    if (!lead) return json({ ok: false, error: 'forbidden' }, 403); parent = String(b.to || '');
    const p = await env.DB.prepare("SELECT 1 AS x FROM school_comments WHERE id = ? AND listing_id = ? AND parent_id = ''").bind(parent, row.id).first(); if (!p) return json({ ok: false, error: 'not_found' }, 404);
  }
  const key = 'pubcomment:' + u.id; if (await rateLimited(env, key, lead ? 200 : 20, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  await env.DB.prepare('INSERT INTO school_comments (id, listing_id, user_id, author_name, author_role, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, u.id, String(u.name || '').slice(0, 80), lead ? role : '', parent, body, Date.now()).run();
  return json({ ok: true });
}
