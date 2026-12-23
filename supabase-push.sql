-- JR Finance — Tabela segura de inscrições Web Push (Supabase / Postgres)
-- Cole este código no SQL Editor do Supabase e clique em "Run".

create table if not exists public.push_subscriptions (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

-- Segurança: cada cliente só gerencia a própria inscrição de notificação.
-- O envio em massa para todos é feito EXCLUSIVAMENTE pela Edge Function "send-push".
alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from anon;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;
grant select, delete on table public.push_subscriptions to service_role;

drop policy if exists "push_subs_select_own" on public.push_subscriptions;
create policy "push_subs_select_own"
  on public.push_subscriptions for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "push_subs_insert_own" on public.push_subscriptions;
create policy "push_subs_insert_own"
  on public.push_subscriptions for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "push_subs_update_own" on public.push_subscriptions;
create policy "push_subs_update_own"
  on public.push_subscriptions for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

drop policy if exists "push_subs_delete_own" on public.push_subscriptions;
create policy "push_subs_delete_own"
  on public.push_subscriptions for delete
  to authenticated
  using ( (select auth.uid()) = user_id );
