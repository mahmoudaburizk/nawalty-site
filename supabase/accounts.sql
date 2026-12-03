-- حسابات البرنامج: الدخول بس للي المدير بيضيفهم
alter table public.profiles add column if not exists active boolean not null default false;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.can_post() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and not banned from public.profiles where id = auth.uid()), false)
$$;

-- أول حساب يطلب الإدارة بياخدها، وبعد كده مقفولة
create or replace function public.admin_exists() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where is_admin)
$$;
grant execute on function public.admin_exists() to anon, authenticated;

create or replace function public.claim_admin() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(4242);
  if exists(select 1 from public.profiles where is_admin) then raise exception 'admin already exists'; end if;
  update public.profiles set is_admin = true, active = true where id = auth.uid();
end $$;

-- التاجر يعدّل اسمه وشغله بس، الرقم من الإدارة
revoke update on public.profiles from authenticated, anon;
grant update (name, kind) on public.profiles to authenticated;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (id = auth.uid() or public.is_member());
drop policy if exists "posts read" on public.posts;
create policy "posts read" on public.posts for select to authenticated using (public.is_member());
drop policy if exists "comments read" on public.comments;
create policy "comments read" on public.comments for select to authenticated using (public.is_member());
drop policy if exists "likes read" on public.likes;
create policy "likes read" on public.likes for select to authenticated using (public.is_member());
drop policy if exists "likes insert" on public.likes;
create policy "likes insert" on public.likes for insert to authenticated with check (user_id = auth.uid() and public.can_post());
drop policy if exists "messages read" on public.messages;
create policy "messages read" on public.messages for select to authenticated using ((sender = auth.uid() or recipient = auth.uid()) and public.is_member());
