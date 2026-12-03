-- رسايل المدير للتجار: بتظهر على الشاشة ومابتتقفلش غير بـ«موافق»
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null default '' check (char_length(title) <= 80),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "ann read" on public.announcements;
create policy "ann read" on public.announcements for select to authenticated using (true);
drop policy if exists "ann admin insert" on public.announcements;
create policy "ann admin insert" on public.announcements for insert to authenticated with check (public.is_admin());
drop policy if exists "ann admin delete" on public.announcements;
create policy "ann admin delete" on public.announcements for delete to authenticated using (public.is_admin());
revoke all on public.announcements from anon;
grant select, insert, delete on public.announcements to authenticated;

-- مين داس «موافق»: صف واحد لكل تاجر لكل رسالة، المدير بس اللي يشوفهم
create table if not exists public.announcement_acks (
  ann_id bigint not null references public.announcements(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (ann_id, user_id)
);
alter table public.announcement_acks enable row level security;
drop policy if exists "ack insert own" on public.announcement_acks;
create policy "ack insert own" on public.announcement_acks for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "ack read" on public.announcement_acks;
create policy "ack read" on public.announcement_acks for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.announcement_acks from anon;
grant select, insert on public.announcement_acks to authenticated;
