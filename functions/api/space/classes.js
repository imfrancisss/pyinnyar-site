import { LROW, json, readJson, userFromSession, spaceAccess, sameOrigin, normEmail, classKey, CLASS_NAME_MAX, classCtx, cleanText, rateLimited, noteEvent, sendMail, isLead, isStaffRole, actingAs, AD_ID } from '../../../src/lib.js';
// POST { id, action, ... }  everything about classes
//  owner or manager: add {name,key?} | rename {key,name} | assign {key,email,on}     owner only: delete {key}
//  owner, manager or the teacher of that class:  student {key,email,on} | approve {key,email} | reject {key,email}
//  subjects: subjectAdd | subjectRemove {key,subject} (owner, manager, class teacher)   subjectAssign {key,subject,email,on} (owner, manager)   subjectStudent {key,subject,email,on} (whoever teaches it)
//  sections of a grade (schools only): sectionAdd {key: grade, name} (owner, manager) | section {key: grade, email, section: key or ''} puts a student into one section (whoever runs the grade)
//     approve also takes {section}
//  student, or a guardian with as=childId: join {keys:[..]} | leave {key}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare(`SELECT ${LROW} FROM listings WHERE id = ? AND status = 'approved'`).bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const who = await actingAs(env, u, b.as); if (!who || (who.guardian && b.action !== 'join' && b.action !== 'leave')) return json({ ok: false, error: 'forbidden' }, 403);
  const me = String(who.user.email).toLowerCase(); const act = b.action;
  const key = 'classes:' + u.id; if (await rateLimited(env, key, 300, 24 * 3600 * 1000)) return json({ ok: false, error: 'rate_limited' }, 429); await noteEvent(env, key);
  const has = async (k) => !!(await env.DB.prepare('SELECT 1 AS x FROM classes WHERE listing_id = ? AND key = ?').bind(row.id, k).first());
  const now = Date.now(); const parentOfKey = async (k) => ((await env.DB.prepare('SELECT parent FROM classes WHERE listing_id = ? AND key = ?').bind(row.id, k).first()) || {}).parent || '';
  const inSection = async (grade, email, section) => {   // a student is in at most one section of a grade
    await env.DB.prepare('DELETE FROM class_students WHERE listing_id = ?1 AND email = ?2 AND class_key IN (SELECT key FROM classes WHERE listing_id = ?1 AND parent = ?3)').bind(row.id, email, grade).run();
    if (section) await env.DB.prepare("INSERT INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'active', ?)").bind(row.id, section, email, now).run();
  };

  // ---- students asking to join or leaving (they may belong to several classes)
  if (act === 'join') {
    if (me === row.owner_email) return json({ ok: false, error: 'is_owner' }, 400);
    const keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).map(classKey).filter(Boolean))].slice(0, 20); if (!keys.length) return json({ ok: false, error: 'no_class' }, 400);
    for (const k of keys) if (!(await has(k)) || (await parentOfKey(k))) return json({ ok: false, error: 'bad_class' }, 400);
    const mem = await env.DB.prepare('SELECT role, status FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, me).first();
    if (mem && mem.role !== 'student') return json({ ok: false, error: 'already_other_role' }, 409);
    if (!mem) await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'pending', '')").bind(row.id, me, me, now).run();
    else if (mem.status === 'rejected') await env.DB.prepare("UPDATE listing_members SET status = 'pending' WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, me).run();
    for (const k of keys) await env.DB.prepare("INSERT INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'pending', ?) ON CONFLICT (listing_id, class_key, email) DO UPDATE SET status = CASE WHEN class_students.status = 'active' THEN 'active' ELSE 'pending' END").bind(row.id, k, me, now).run();
    return json({ ok: true });
  }
  if (act === 'leave') {
    const k0 = classKey(b.key), k = (await parentOfKey(k0)) || k0; await inSection(k, me, ''); await env.DB.prepare('DELETE FROM class_students WHERE listing_id = ? AND class_key = ? AND email = ?').bind(row.id, k, me).run();
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM class_students WHERE listing_id = ? AND email = ?').bind(row.id, me).first();
    if (!left.n) await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, me).run();
    return json({ ok: true });
  }

  const acc = await spaceAccess(env, u, row); if (!acc || !isStaffRole(acc.role)) return json({ ok: false, error: 'forbidden' }, 403);
  const ctx = await classCtx(env, row, u, acc.role); const owner = acc.role === 'owner'; const lead = isLead(acc.role);

  if (act === 'add') {
    if (!lead) return json({ ok: false, error: 'forbidden' }, 403);
    const name = cleanText(b.name, CLASS_NAME_MAX); let k = classKey(b.key || name) || 'c' + crypto.randomUUID().slice(0, 8); if (!name) return json({ ok: false, error: 'bad_text' }, 400);
    if (ctx.classes.filter((c) => !c.parent).length >= 60) return json({ ok: false, error: 'too_many' }, 400);
    if (ctx.classes.some((c) => c.name.toLowerCase() === name.toLowerCase()) || (b.key && await has(k))) return json({ ok: false, error: 'exists' }, 409);
    if (await has(k)) k = 'c' + crypto.randomUUID().slice(0, 12); // two long names can start the same way
    await env.DB.prepare('INSERT INTO classes (id, listing_id, key, name, created_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, k, name, now).run(); return json({ ok: true, key: k });
  }
  if (act === 'sectionAdd') {
    if (!lead) return json({ ok: false, error: 'forbidden' }, 403); if (row.kind !== 'school') return json({ ok: false, error: 'only_school' }, 400);
    const g = classKey(b.key), name = cleanText(b.name, CLASS_NAME_MAX); const grade = ctx.classes.find((c) => c.key === g && !c.parent); if (!grade || !name) return json({ ok: false, error: 'bad_text' }, 400);
    const sib = ctx.classes.filter((c) => c.parent === g); if (sib.length >= 26) return json({ ok: false, error: 'too_many' }, 400); if (sib.some((c) => c.label.toLowerCase() === name.toLowerCase())) return json({ ok: false, error: 'exists' }, 409);
    let k = (g.slice(0, 11) + '--' + classKey(name).slice(0, 10)).replace(/-+$/, ''); if (!classKey(name) || (await has(k))) k = 's' + crypto.randomUUID().slice(0, 12);
    await env.DB.prepare('INSERT INTO classes (id, listing_id, key, name, created_at, parent) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), row.id, k, name, now, g).run(); return json({ ok: true, key: k });
  }
  if (act === 'section') {
    const g = classKey(b.key), s = b.section ? classKey(b.section) : '', email = normEmail(b.email); if (!email || !ctx.full.has(g)) return json({ ok: false, error: 'forbidden' }, 403);
    if (s && ctx.parentOf[s] !== g) return json({ ok: false, error: 'bad_class' }, 400);
    if (!(await env.DB.prepare("SELECT 1 AS x FROM class_students WHERE listing_id = ? AND class_key = ? AND email = ? AND status = 'active'").bind(row.id, g, email).first())) return json({ ok: false, error: 'not_student' }, 400);
    await inSection(g, email, s); return json({ ok: true });
  }
  if (act === 'rename') { if (!lead) return json({ ok: false, error: 'forbidden' }, 403); const name = cleanText(b.name, CLASS_NAME_MAX); if (!name) return json({ ok: false, error: 'bad_text' }, 400); await env.DB.prepare('UPDATE classes SET name = ? WHERE listing_id = ? AND key = ?').bind(name, row.id, classKey(b.key)).run(); return json({ ok: true }); }
  if (act === 'delete') {
    if (!owner) return json({ ok: false, error: 'forbidden' }, 403);   // only the owner can delete a class
    const k = classKey(b.key);
    for (const one of [k, ...ctx.classes.filter((c) => c.parent === k).map((c) => c.key)]) for (const t of ['classes', 'class_teachers', 'class_students', 'class_subjects', 'subject_teachers', 'subject_skips', 'timetable']) await env.DB.prepare(`DELETE FROM ${t} WHERE listing_id = ? AND ${t === 'classes' ? 'key' : 'class_key'} = ?`).bind(row.id, one).run();
    return json({ ok: true });
  }
  if (act === 'assign') {
    if (!lead) return json({ ok: false, error: 'forbidden' }, 403);
    const k = classKey(b.key); const email = normEmail(b.email); if (!email || !(await has(k))) return json({ ok: false, error: 'bad_request' }, 400);
    const t = await env.DB.prepare("SELECT 1 AS x FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'manager' AND status = 'active'").bind(row.id, email).first(); if (!t) return json({ ok: false, error: 'not_teacher' }, 400);
    if (b.on) await env.DB.prepare('INSERT OR IGNORE INTO class_teachers (listing_id, class_key, email) VALUES (?, ?, ?)').bind(row.id, k, email).run();
    else await env.DB.prepare('DELETE FROM class_teachers WHERE listing_id = ? AND class_key = ? AND email = ?').bind(row.id, k, email).run();
    return json({ ok: true });
  }
  // ---- subjects of a class, each with its own teachers
  if (act === 'subjectAdd' || act === 'subjectRemove' || act === 'subjectAssign' || act === 'subjectStudent') {
    const k = classKey(b.key), g = ctx.parentOf[k] || k; const name = cleanText(b.subject, 40); if (!name || !(await has(k)))   // subjects belong to the grade; every section has the same ones, with its own teachers
      return json({ ok: false, error: 'bad_text' }, 400);
    if (act === 'subjectAdd') {
      if (!ctx.full.has(g)) return json({ ok: false, error: 'forbidden' }, 403);
      const have = (await env.DB.prepare('SELECT name FROM class_subjects WHERE listing_id = ? AND class_key = ?').bind(row.id, g).all()).results || [];
      if (have.some((x) => x.name.toLowerCase() === name.toLowerCase())) return json({ ok: false, error: 'exists' }, 409); if (have.length >= 30) return json({ ok: false, error: 'too_many' }, 400);
      await env.DB.prepare('INSERT INTO class_subjects (listing_id, class_key, name, created_at) VALUES (?, ?, ?, ?)').bind(row.id, g, name, now).run(); return json({ ok: true });
    }
    if (!(await env.DB.prepare('SELECT 1 AS x FROM class_subjects WHERE listing_id = ? AND class_key = ? AND name = ?').bind(row.id, g, name).first())) return json({ ok: false, error: 'not_found' }, 404);
    if (act === 'subjectRemove') {   // marks that were already sent stay with the students
      if (!ctx.full.has(g)) return json({ ok: false, error: 'forbidden' }, 403);
      for (const [t, col] of [['class_subjects', 'name'], ['subject_teachers', 'subject'], ['subject_skips', 'subject']]) await env.DB.prepare(`DELETE FROM ${t} WHERE listing_id = ?1 AND (class_key = ?2 OR class_key IN (SELECT key FROM classes WHERE listing_id = ?1 AND parent = ?2)) AND ${col} = ?3`).bind(row.id, g, name).run(); return json({ ok: true });
    }
    const email = normEmail(b.email); if (!email) return json({ ok: false, error: 'bad_email' }, 400);
    if (act === 'subjectAssign') {
      if (!lead) return json({ ok: false, error: 'forbidden' }, 403);
      if (!(await env.DB.prepare("SELECT 1 AS x FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'manager' AND status = 'active'").bind(row.id, email).first())) return json({ ok: false, error: 'not_teacher' }, 400);
      if (b.on) await env.DB.prepare('INSERT OR IGNORE INTO subject_teachers (listing_id, class_key, subject, email) VALUES (?, ?, ?, ?)').bind(row.id, k, name, email).run();
      else await env.DB.prepare('DELETE FROM subject_teachers WHERE listing_id = ? AND class_key = ? AND subject = ? AND email = ?').bind(row.id, k, name, email).run(); return json({ ok: true });
    }
    if (!ctx.teaches(k, name)) return json({ ok: false, error: 'forbidden' }, 403);   // on = this student takes the subject
    if (b.on) await env.DB.prepare('DELETE FROM subject_skips WHERE listing_id = ? AND class_key IN (?, ?) AND subject = ? AND email = ?').bind(row.id, k, g, name, email).run();
    else await env.DB.prepare('INSERT OR IGNORE INTO subject_skips (listing_id, class_key, subject, email) VALUES (?, ?, ?, ?)').bind(row.id, k, name, email).run();
    return json({ ok: true });
  }
  // the rest touches students of one class: owner or that class's teacher
  const k = classKey(b.key); const email = normEmail(b.email); if (!email || !(await has(k))) return json({ ok: false, error: 'bad_request' }, 400);
  if (!ctx.mine.has(k)) return json({ ok: false, error: 'forbidden' }, 403);
  const grade = ctx.parentOf[k] || '';   // set when k is a section
  const dropIfEmpty = async () => { const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM class_students WHERE listing_id = ? AND email = ?').bind(row.id, email).first(); if (!left.n) await env.DB.prepare("DELETE FROM listing_members WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, email).run(); };
  if (act === 'student') {
    if (!b.on) { if (!grade) await inSection(k, email, ''); await env.DB.prepare('DELETE FROM class_students WHERE listing_id = ? AND class_key = ? AND email = ?').bind(row.id, k, email).run(); await dropIfEmpty(); return json({ ok: true }); }
    if (email === row.owner_email || email === me) return json({ ok: false, error: 'is_owner' }, 400);
    const mem = await env.DB.prepare('SELECT role FROM listing_members WHERE listing_id = ? AND email = ?').bind(row.id, email).first();
    if (mem && mem.role !== 'student') return json({ ok: false, error: 'already_other_role' }, 409);
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM listing_members WHERE listing_id = ?').bind(row.id).first()).n; if (!mem && n >= 600) return json({ ok: false, error: 'too_many' }, 400);
    if (!mem) {
      await env.DB.prepare("INSERT INTO listing_members (listing_id, email, added_by, created_at, role, status, grade) VALUES (?, ?, ?, ?, 'student', 'active', '')").bind(row.id, email, me, now).run();
      await sendMail(env, email, `You joined ${row.name} on Pyin Nyar`, `Hello,\n\n${u.name} added you as a student of "${row.name}" on Pyin Nyar.\n\nOpen pyinnyar.app, sign in with this email (${email}) and tap Learning to see announcements, the calendar and messages for your classes.`);
    } else await env.DB.prepare("UPDATE listing_members SET status = 'active' WHERE listing_id = ? AND email = ?").bind(row.id, email).run();
    await env.DB.prepare("INSERT INTO class_students (listing_id, class_key, email, status, created_at) VALUES (?, ?, ?, 'active', ?) ON CONFLICT (listing_id, class_key, email) DO UPDATE SET status = 'active'").bind(row.id, grade || k, email, now).run(); if (grade) await inSection(grade, email, k);
    return json({ ok: true });
  }
  if (act === 'approve') {
    await env.DB.prepare("UPDATE class_students SET status = 'active' WHERE listing_id = ? AND class_key = ? AND email = ?").bind(row.id, k, email).run();
    await env.DB.prepare("UPDATE listing_members SET status = 'active' WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, email).run();
    const s = b.section ? classKey(b.section) : ''; if (s && ctx.parentOf[s] === k) await inSection(k, email, s); return json({ ok: true });
  }
  if (act === 'reject') {
    await env.DB.prepare("UPDATE class_students SET status = 'rejected' WHERE listing_id = ? AND class_key = ? AND email = ? AND status = 'pending'").bind(row.id, k, email).run();
    const keep = await env.DB.prepare("SELECT COUNT(*) AS n FROM class_students WHERE listing_id = ? AND email = ? AND status IN ('active', 'pending')").bind(row.id, email).first();
    if (!keep || !keep.n) await env.DB.prepare('DELETE FROM applications WHERE listing_id = ? AND email = ?').bind(row.id, email).run();
    if (!keep || !keep.n) await env.DB.prepare("UPDATE listing_members SET status = 'rejected' WHERE listing_id = ? AND email = ? AND role = 'student'").bind(row.id, email).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'bad_action' }, 400);
}
