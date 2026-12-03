// إدارة حسابات التجار — بتشتغل على السيرفر بس، ومحدش يقدر يستخدمها غير المدير
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const emailOf = (p: string) => `t${p}@nawalty.app`;
const okPhone = (p: unknown) => typeof p === 'string' && /^01\d{9}$/.test(p);
const KINDS = ['تاجر', 'مصنع', 'جلاب', 'بائع'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: 'سجل دخول الأول' }, 401);
    const { data: me } = await admin.from('profiles').select('is_admin').eq('id', user.id).single();
    if (!me?.is_admin) return json({ error: 'مش مسموح' }, 403);

    const b = await req.json();
    if (b.action === 'list') {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) throw error;
      const { data: profiles } = await admin.from('profiles').select('*').order('created_at', { ascending: false });
      const seen = Object.fromEntries(data.users.map((u) => [u.id, u.last_sign_in_at]));
      // النشاط بتاع آخر ١٢٠ يوم: مين وإمتى بس، من غير نص الرسايل
      const since = new Date(Date.now() - 120 * 864e5).toISOString();
      const [{ count: posts }, { count: messages }, { count: comments }, p, c, m, l] = await Promise.all([
        admin.from('posts').select('id', { count: 'exact', head: true }),
        admin.from('messages').select('id', { count: 'exact', head: true }),
        admin.from('comments').select('id', { count: 'exact', head: true }),
        admin.from('posts').select('author,type,created_at').gte('created_at', since).limit(20000),
        admin.from('comments').select('author,created_at').gte('created_at', since).limit(20000),
        admin.from('messages').select('sender,recipient,created_at').gte('created_at', since).limit(50000),
        admin.from('likes').select('user_id,created_at').gte('created_at', since).limit(50000),
      ]);
      return json({
        traders: (profiles || []).map((x) => ({ ...x, last_sign_in_at: seen[x.id] || null })),
        posts, messages, comments,
        activity: { posts: p.data || [], comments: c.data || [], messages: m.data || [], likes: l.data || [] },
      });
    }
    if (b.action === 'create') {
      const name = String(b.name || '').trim();
      if (name.length < 2) return json({ error: 'اكتب اسم التاجر' }, 400);
      if (!okPhone(b.phone)) return json({ error: 'رقم الموبايل لازم ١١ رقم ويبدأ بـ 01' }, 400);
      if (String(b.password || '').length < 6) return json({ error: 'كلمة السر لازم ٦ حروف أو أرقام على الأقل' }, 400);
      const kind = KINDS.includes(b.kind) ? b.kind : 'تاجر';
      const { data, error } = await admin.auth.admin.createUser({ email: emailOf(b.phone), password: b.password, email_confirm: true, user_metadata: { name, phone: b.phone, kind } });
      if (error) return json({ error: /already/i.test(error.message) ? 'الرقم ده عليه حساب قبل كده' : error.message }, 400);
      await admin.from('profiles').update({ name, phone: b.phone, kind, active: true }).eq('id', data.user.id);
      return json({ id: data.user.id });
    }
    if (b.action === 'update') {
      if (!b.id) return json({ error: 'مين؟' }, 400);
      const auth: Record<string, string> = {};
      const prof: Record<string, unknown> = {};
      if (b.phone !== undefined) { if (!okPhone(b.phone)) return json({ error: 'رقم الموبايل لازم ١١ رقم ويبدأ بـ 01' }, 400); auth.email = emailOf(b.phone); prof.phone = b.phone; }
      if (b.password) { if (String(b.password).length < 6) return json({ error: 'كلمة السر لازم ٦ حروف أو أرقام على الأقل' }, 400); auth.password = b.password; }
      if (b.name !== undefined) { const n = String(b.name).trim(); if (n.length < 2) return json({ error: 'اكتب اسم التاجر' }, 400); prof.name = n; }
      if (b.kind !== undefined) prof.kind = KINDS.includes(b.kind) ? b.kind : 'تاجر';
      if (b.active !== undefined) { if (b.id === user.id && !b.active) return json({ error: 'مينفعش توقف حسابك انت' }, 400); prof.active = !!b.active; }
      if (b.banned !== undefined) prof.banned = !!b.banned;
      if (Object.keys(auth).length) {
        const { error } = await admin.auth.admin.updateUserById(b.id, { ...auth, ...(auth.email ? { email_confirm: true } : {}) });
        if (error) return json({ error: /already/i.test(error.message) ? 'الرقم ده عليه حساب تاني' : error.message }, 400);
      }
      if (Object.keys(prof).length) { const { error } = await admin.from('profiles').update(prof).eq('id', b.id); if (error) throw error; }
      return json({ ok: true });
    }
    if (b.action === 'delete') {
      if (!b.id || b.id === user.id) return json({ error: 'مينفعش تمسح حسابك انت' }, 400);
      const { data: files } = await admin.storage.from('post-images').list(b.id, { limit: 1000 });
      if (files?.length) await admin.storage.from('post-images').remove(files.map((f) => `${b.id}/${f.name}`));
      const { error } = await admin.auth.admin.deleteUser(b.id);
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ error: 'طلب مش معروف' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || 'حصل خطأ' }, 500);
  }
});
