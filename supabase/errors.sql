-- أخطاء التطبيق: الموبايل بيبعتها لوحده، والمدير بس اللي يشوفها
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) <= 500),
  detail text not null default '' check (char_length(detail) <= 4000),
  page text not null default '' check (char_length(page) <= 100),
  version text not null default '' check (char_length(version) <= 40),
  device text not null default '' check (char_length(device) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;

drop policy if exists "errors insert own" on public.app_errors;
create policy "errors insert own" on public.app_errors for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "errors admin read" on public.app_errors;
create policy "errors admin read" on public.app_errors for select to authenticated using (public.is_admin());
drop policy if exists "errors admin delete" on public.app_errors;
create policy "errors admin delete" on public.app_errors for delete to authenticated using (public.is_admin());

revoke all on public.app_errors from anon;
grant select, insert, delete on public.app_errors to authenticated;
