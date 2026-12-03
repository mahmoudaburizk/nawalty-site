// إشعارات الموبايل: بوست جديد، رسالة، تعليق على بوستك
// مفاتيح الإرسال (VAPID) بتتعمل هنا أول مرة وتتخزن في جدول محدش يوصله غير السيرفر
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const APP_URL = 'https://mahmoudaburizk.github.io/nawalty-site/';
const TYPES: Record<string, string> = { offer: 'عندي خرشوف', request: 'مطلوب خرشوف', general: 'كلام عام' };
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

let KEYS: CryptoKeyPair | null = null;
async function vapidKeys(): Promise<CryptoKeyPair> {
  if (KEYS) return KEYS;
  const { data } = await admin.from('push_keys').select('jwk').eq('id', 1).maybeSingle();
  if (data) return (KEYS = await webpush.importVapidKeys(data.jwk));
  const fresh = await webpush.generateVapidKeys({ extractable: true });
  const jwk = await webpush.exportVapidKeys(fresh);
  const ins = await admin.from('push_keys').insert({ id: 1, jwk });
  if (ins.error) { // طلبين في نفس اللحظة: ناخد اللي اتخزن
    const again = await admin.from('push_keys').select('jwk').eq('id', 1).single();
    return (KEYS = await webpush.importVapidKeys(again.data!.jwk));
  }
  return (KEYS = fresh);
}

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; prefs: Record<string, boolean> };
async function sendAll(subs: Sub[], payload: Record<string, unknown>) {
  if (!subs.length) return { sent: 0, gone: 0, failed: 0 };
  const server = await webpush.ApplicationServer.new({ contactInformation: APP_URL, vapidKeys: await vapidKeys() });
  let sent = 0, gone = 0, failed = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await server.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify(payload), { ttl: 24 * 3600, topic: String(payload.tag || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined });
      sent++;
    } catch (e) {
      // الموبايل لغى الاشتراك أو اتمسح: نشيله
      if (e instanceof webpush.PushMessageError && (e.isGone() || e.response.status === 404)) {
        gone++; await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
      } else { failed++; console.error('push failed', String(e)); }
    }
  }));
  return { sent, gone, failed };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    // المفتاح العام: الموبايل محتاجه عشان يشترك
    if (b.action === 'key') {
      const k = await vapidKeys();
      return json({ key: await webpush.exportApplicationServerKey(k) });
    }

    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: 'سجل دخول الأول' }, 401);
    const { data: me } = await admin.from('profiles').select('id,name,active,banned,is_admin').eq('id', user.id).single();
    if (!me?.active) return json({ error: 'مش مسموح' }, 403);

    const id = Number(b.id);
    if (!['post', 'msg', 'comment', 'test', 'announce'].includes(b.kind) || (b.kind !== 'test' && !Number.isFinite(id))) return json({ error: 'طلب غلط' }, 400);
    const recent = (iso: string) => Date.now() - new Date(iso).getTime() < 15 * 60 * 1000;
    const name = me.name || 'تاجر';
    let subs: Sub[] = [];
    let payload: Record<string, unknown> = {};

    if (b.kind === 'test') { // تجربة: إشعار لنفس الموبايلات بتاعتي
      const { data } = await admin.from('push_subs').select('*').eq('user_id', me.id);
      subs = data || [];
      payload = { title: 'نوالتي', body: 'الإشعارات شغالة ✓', tag: 'test', url: APP_URL };
      return json(await sendAll(subs, payload));
    }

    // نتأكد إن الحاجة دي بتاعة اللي بيطلب، وجديدة، ومحدش بعت عنها قبل كده
    if (b.kind === 'announce') { // رسالة من المدير لكل التجار
      if (!me.is_admin) return json({ error: 'مش مسموح' }, 403);
      const { data: a } = await admin.from('announcements').select('id,title,body,created_at').eq('id', id).single();
      if (!a || !recent(a.created_at)) return json({ error: 'مش مسموح' }, 403);
      const { data } = await admin.from('push_subs').select('*, profiles!inner(active)').neq('user_id', me.id).eq('profiles.active', true);
      subs = data || [];
      payload = { title: a.title || 'رسالة من نوالتي', body: cut(a.body, 140), tag: `ann-${a.id}`, url: APP_URL };
    } else if (b.kind === 'post') {
      const { data: p } = await admin.from('posts').select('id,author,type,body,created_at').eq('id', id).single();
      if (!p || p.author !== me.id || !recent(p.created_at)) return json({ error: 'مش مسموح' }, 403);
      const { data } = await admin.from('push_subs').select('*, profiles!inner(active)').neq('user_id', me.id).eq('profiles.active', true);
      subs = (data || []).filter((s: Sub) => s.prefs?.posts !== false);
      payload = { title: `${name} · ${TYPES[p.type] || 'بوست جديد'}`, body: cut(p.body, 140), tag: `post-${p.id}`, url: APP_URL + '?open=market' };
    } else if (b.kind === 'msg') {
      const { data: m } = await admin.from('messages').select('id,sender,recipient,body,created_at').eq('id', id).single();
      if (!m || m.sender !== me.id || !recent(m.created_at)) return json({ error: 'مش مسموح' }, 403);
      const { data } = await admin.from('push_subs').select('*').eq('user_id', m.recipient);
      subs = (data || []).filter((s: Sub) => s.prefs?.msgs !== false);
      payload = { title: `رسالة من ${name}`, body: cut(m.body, 140), tag: `chat-${me.id}`, url: APP_URL + `?open=chat&with=${me.id}` };
    } else {
      const { data: c } = await admin.from('comments').select('id,post_id,author,body,created_at').eq('id', id).single();
      if (!c || c.author !== me.id || !recent(c.created_at)) return json({ error: 'مش مسموح' }, 403);
      const { data: p } = await admin.from('posts').select('author').eq('id', c.post_id).single();
      if (!p || p.author === me.id) return json({ sent: 0 });
      const { data } = await admin.from('push_subs').select('*').eq('user_id', p.author);
      subs = (data || []).filter((s: Sub) => s.prefs?.comments !== false);
      payload = { title: `${name} علّق على بوستك`, body: cut(c.body, 140), tag: `post-${c.post_id}`, url: APP_URL + '?open=market' };
    }

    const once = await admin.from('push_sent').insert({ kind: b.kind, ref: id });
    if (once.error) return json({ sent: 0, dup: true });
    return json(await sendAll(subs, payload));
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
