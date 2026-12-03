-- نسخة الدفتر على السيرفر: صف واحد مضغوط لكل تاجر، محدش يشوفه غير صاحبه
create table if not exists public.ledger_backups (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  data text not null check (char_length(data) <= 8000000),
  bytes int not null default 0,
  hash text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.ledger_backups enable row level security;

drop policy if exists "backup read own" on public.ledger_backups;
create policy "backup read own" on public.ledger_backups for select to authenticated using (user_id = auth.uid());
drop policy if exists "backup insert own" on public.ledger_backups;
create policy "backup insert own" on public.ledger_backups for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "backup update own" on public.ledger_backups;
create policy "backup update own" on public.ledger_backups for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.ledger_backups from anon;
grant select, insert, update on public.ledger_backups to authenticated;
