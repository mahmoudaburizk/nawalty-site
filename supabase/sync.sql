-- مزامنة الدفتر بين كذا موبايل لنفس التاجر: كل قيد/دفعة/حساب صف لوحده
-- rev رقم بيزيد مع كل تعديل، فكل موبايل بيسحب بس اللي اتغير من بعد آخر مرة
create sequence if not exists public.ledger_rev_seq;
create table if not exists public.ledger_items (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  id text not null check (char_length(id) <= 300),
  data jsonb,
  o int not null default 0,
  deleted boolean not null default false,
  dev text not null default '' check (char_length(dev) <= 60),
  rev bigint not null default nextval('public.ledger_rev_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (pg_column_size(data) <= 1000000)
);
create index if not exists ledger_items_rev_idx on public.ledger_items (user_id, rev);

create or replace function public.ledger_items_touch() returns trigger language plpgsql as $$
begin
  new.rev := nextval('public.ledger_rev_seq');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ledger_items_touch on public.ledger_items;
create trigger ledger_items_touch before insert or update on public.ledger_items for each row execute function public.ledger_items_touch();

alter table public.ledger_items enable row level security;
drop policy if exists "ledger own read" on public.ledger_items;
create policy "ledger own read" on public.ledger_items for select to authenticated using (user_id = auth.uid());
drop policy if exists "ledger own insert" on public.ledger_items;
create policy "ledger own insert" on public.ledger_items for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "ledger own update" on public.ledger_items;
create policy "ledger own update" on public.ledger_items for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.ledger_items from anon;
grant select, insert, update on public.ledger_items to authenticated;
grant usage on sequence public.ledger_rev_seq to authenticated;
