-- إشعارات الموبايل: اشتراك كل موبايل، ومفاتيح الإرسال (السيرفر بس اللي يوصلها)
create table if not exists public.push_subs (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  prefs jsonb not null default '{"posts":true,"msgs":true,"comments":true}',
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs (user_id);
alter table public.push_subs enable row level security;
drop policy if exists "push own read" on public.push_subs;
create policy "push own read" on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists "push own insert" on public.push_subs;
create policy "push own insert" on public.push_subs for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "push own update" on public.push_subs;
create policy "push own update" on public.push_subs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "push own delete" on public.push_subs;
create policy "push own delete" on public.push_subs for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subs from anon;
grant select, insert, update, delete on public.push_subs to authenticated;

-- مفاتيح VAPID: بتتعمل جوه دالة السيرفر نفسها ومحدش يقدر يقراها غيرها
create table if not exists public.push_keys (id int primary key, jwk jsonb not null);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

-- كل بوست/رسالة/تعليق يتبعت عنه إشعار مرة واحدة بس
create table if not exists public.push_sent (kind text not null, ref bigint not null, at timestamptz not null default now(), primary key (kind, ref));
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;
