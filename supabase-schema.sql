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

-- Controle atômico e persistente de rate limit para a Edge Function jr-ai
create table if not exists public.ai_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (user_id, window_start)
);

alter table public.ai_rate_limits enable row level security;
revoke all on table public.ai_rate_limits from anon;
revoke all on table public.ai_rate_limits from authenticated;
grant select, insert, update, delete on table public.ai_rate_limits to service_role;

create index if not exists idx_ai_rate_limits_window_start
  on public.ai_rate_limits (window_start);

create or replace function public.check_ai_rate_limit(
  p_user_id uuid,
  p_max_hits integer default 15,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz;
  v_hits integer;
begin
  if p_user_id is null or p_max_hits <= 0 or p_window_seconds <= 0 then
    return false;
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );

  insert into public.ai_rate_limits (user_id, window_start, hits)
  values (p_user_id, v_window_start, 1)
  on conflict (user_id, window_start)
  do update set hits = public.ai_rate_limits.hits + 1
  returning hits into v_hits;

  if v_hits = 1 then
    delete from public.ai_rate_limits
    where user_id = p_user_id
      and window_start < now() - interval '1 hour';
  end if;

  return v_hits <= p_max_hits;
end;
$$;

revoke all on function public.check_ai_rate_limit(uuid, integer, integer) from public;
revoke all on function public.check_ai_rate_limit(uuid, integer, integer) from anon;
revoke all on function public.check_ai_rate_limit(uuid, integer, integer) from authenticated;
grant execute on function public.check_ai_rate_limit(uuid, integer, integer) to service_role;
