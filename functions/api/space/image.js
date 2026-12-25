import { userFromSession, spaceAccess, classCtx, parseAud, audVisible, isStaffRole, actingAs, picture, LROW, AD_ID } from '../../../src/lib.js';
// GET ?id=school&a=announcement | &c=comment, &as=child -> one picture, only for people who may read that announcement.
export async function onRequestGet({ request, env }) {
  const no = () => new Response('not found', { status: 404 }); const q = new URL(request.url).searchParams, id = q.get('id') || '', a = q.get('a') || '', c = q.get('c') || '';
  if (!AD_ID.test(id) || !AD_ID.test(a || c)) return no();
  const u = await userFromSession(request, env); if (!u) return no();
  const [row, who, x] = await Promise.all([env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(id).first(), actingAs(env, u, q.get('as')),
    (a ? env.DB.prepare('SELECT image, audience, author_email FROM announcements WHERE id = ? AND listing_id = ?').bind(a, id) : env.DB.prepare('SELECT c.image, a.audience, a.author_email FROM ann_comments c JOIN announcements a ON a.id = c.announcement_id WHERE c.id = ? AND c.listing_id = ?').bind(c, id)).first()]);
  if (!row || !who || !x) return no();
  const acc = await spaceAccess(env, who.user, row); if (!acc || acc.role === 'pending' || acc.role === 'rejected' || (who.guardian && isStaffRole(acc.role))) return no();
  const aud = parseAud(x.audience); const ctx = await classCtx(env, row, who.user, acc.role);
  if (x.author_email !== String(who.user.email).toLowerCase() && !audVisible(aud.length ? aud : ['*'], acc.role, ctx.see)) return no();
  return picture(x.image, 'private, max-age=604800, immutable');
}
