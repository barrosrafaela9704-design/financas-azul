-- Finanças Azul — Tabela segura multiusuário (Supabase / Postgres)
-- Cole este código no SQL Editor do Supabase e clique em "Run".

create table if not exists public.user_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  store text not null check (store in ('transactions', 'categories', 'accounts', 'recurring', 'settings')),
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, store, id)
);

-- Segurança: cada pessoa só acessa e altera os próprios registros
alter table public.user_records enable row level security;

revoke all on table public.user_records from anon;
grant select, insert, update, delete on table public.user_records to authenticated;

drop policy if exists "user_records_select_own" on public.user_records;
create policy "user_records_select_own"
  on public.user_records for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "user_records_insert_own" on public.user_records;
create policy "user_records_insert_own"
  on public.user_records for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "user_records_update_own" on public.user_records;
create policy "user_records_update_own"
  on public.user_records for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

drop policy if exists "user_records_delete_own" on public.user_records;
create policy "user_records_delete_own"
  on public.user_records for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- Atualiza o horário automaticamente quando um registro muda
create or replace function public.touch_user_records_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_records_updated_at on public.user_records;
create trigger trg_user_records_updated_at
  before update on public.user_records
  for each row
  execute function public.touch_user_records_updated_at();

-- Índices secundários para consultas rápidas nas Edge Functions (push / avisos diários)
create index if not exists idx_user_records_store_id
  on public.user_records (store, id);

create index if not exists idx_user_records_tx_date
  on public.user_records ((data->>'date'))
  where store = 'transactions';
