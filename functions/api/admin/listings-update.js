import { json, readJson, userFromSession, isAdmin, sameOrigin, listingView, AD_ID, sendMail } from '../../../src/lib.js';
// POST { id, action: approve|reject|pending, note? }   (admins only). Approve and reject email the owner.
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const u = await userFromSession(request, env); if (!u) return json({ ok: false, error: 'signin' }, 401);
  if (!isAdmin(env, u)) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await readJson(request); if (!b || !AD_ID.test(String(b.id || ''))) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(b.id).first(); if (!row) return json({ ok: false, error: 'not_found' }, 404);
  const status = b.action === 'approve' ? 'approved' : b.action === 'reject' ? 'rejected' : b.action === 'pending' ? 'pending' : null; if (!status) return json({ ok: false, error: 'bad_action' }, 400);
  const note = String(b.note == null ? '' : b.note).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 300);
  await env.DB.prepare('UPDATE listings SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').bind(status, status === 'rejected' ? note : '', Date.now(), row.id).run();
  let mailed = false;
  if (row.owner_email && status !== row.status) {
    const kindMy = row.kind === 'tuition' ? 'သင်တန်း' : 'ကျောင်း';
    if (status === 'approved') mailed = await sendMail(env, row.owner_email, `အတည်ပြုပြီးပါပြီ / Approved: ${row.name}`,
      `မင်္ဂလာပါ ${row.owner_name || ''}၊\n\nသတင်းကောင်းပါ။ သင်တင်သွင်းထားသော "${row.name}" (${kindMy}) ကို Pyin Nyar မှ စစ်ဆေးအတည်ပြုပြီးပါပြီ။\n\nစီမံခန့်ခွဲရန် pyinnyar.app ကိုဖွင့်ပြီး ပရိုဖိုင် (Profile) ထဲမှ "ဆရာ/ဆရာမအဖြစ် ဝင်ရန်" ကိုရွေးကာ ဤအီးမေးလ် (${row.owner_email}) ဖြင့် ဝင်ရောက်ပါ။ အကောင့်မရှိသေးပါက ဤအီးမေးလ်ဖြင့် အကောင့်အသစ်ဖွင့်ပါ။ ထို့နောက် ကျောင်း (School) စာမျက်နှာတွင် "ပိုင်ရှင် (Owner)" အဖြစ် မြင်ရပါမည်။\n\nPyin Nyar\n\n---\n\nHello ${row.owner_name || ''},\n\nGood news. Pyin Nyar has reviewed "${row.name}" and it is now approved.\n\nTo manage it, open pyinnyar.app, go to Profile, choose "Sign in as a teacher", and use this same email (${row.owner_email}). If you do not have an account yet, create one with this email. Your ${row.kind} will then appear in the School tab with an Owner tag.\n\nPyin Nyar`);
    if (status === 'rejected') mailed = await sendMail(env, row.owner_email, `သင်တင်သွင်းမှုအကြောင်း / About your ${row.kind}: ${row.name}`,
      `မင်္ဂလာပါ ${row.owner_name || ''}၊\n\n"${row.name}" ကို Pyin Nyar သို့ တင်သွင်းပေးသည့်အတွက် ကျေးဇူးတင်ပါသည်။ လက်ရှိတွင် အတည်မပြုနိုင်သေးပါ။${note ? '\n\nအကြောင်းရင်း - ' + note : ''}\n\nအချက်အလက်များကို ပြင်ဆင်ပြီး pyinnyar.app အောက်ခြေရှိ "ကျောင်း (သို့) သင်တန်း ထည့်ရန်" လင့်ခ်မှတစ်ဆင့် ထပ်မံတင်သွင်းနိုင်ပါသည်။\n\nPyin Nyar\n\n---\n\nHello ${row.owner_name || ''},\n\nThank you for submitting "${row.name}" to Pyin Nyar. We could not approve it yet.${note ? '\n\nReason: ' + note : ''}\n\nYou can submit it again with updated details from the "Add your school or tuition" link at the bottom of pyinnyar.app.\n\nPyin Nyar`);
  }
  return json({ ok: true, mailed, listing: listingView(await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(row.id).first()) });
}
