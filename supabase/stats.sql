-- ملخص أرقام كل نوالة: الموبايل بيبعته، والمدير بس اللي يشوفه
create table if not exists public.trader_stats (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  stats jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.trader_stats enable row level security;
drop policy if exists "stats read" on public.trader_stats;
create policy "stats read" on public.trader_stats for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "stats insert" on public.trader_stats;
create policy "stats insert" on public.trader_stats for insert to authenticated with check (user_id = auth.uid() and public.is_member());
drop policy if exists "stats update" on public.trader_stats;
create policy "stats update" on public.trader_stats for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
