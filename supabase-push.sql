-- JR Finance — Tabelas seguras de Web Push + Sino de Notificações (Supabase / Postgres)
-- Cole este código no SQL Editor do Supabase e clique em "Run".
-- Pode rodar mais de uma vez com segurança (idempotente).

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
-- O envio para todos ou para um cliente específico é feito EXCLUSIVAMENTE pela Edge Function "send-push".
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

-- Histórico de notificações para o sino dentro do app (inclusive para quem ainda não permitiu Push)
-- Guarda o modelo com {nome}, {saudacao} e {mes} e o app personaliza para cada cliente!
create table if not exists public.app_notifications (
  id uuid not null default gen_random_uuid() primary key,
  title text not null,
  body text not null,
  target_user_id uuid null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_notifications_target_created
  on public.app_notifications (target_user_id, created_at desc);

create index if not exists idx_app_notifications_created_desc
  on public.app_notifications (created_at desc);

alter table public.app_notifications enable row level security;

revoke all on table public.app_notifications from anon;
grant select on table public.app_notifications to authenticated;
grant select, insert, delete on table public.app_notifications to service_role;

-- Cada cliente vê apenas avisos gerais (target_user_id is null) ou enviados diretamente para ele
drop policy if exists "app_notif_select_visible" on public.app_notifications;
create policy "app_notif_select_visible"
  on public.app_notifications for select
  to authenticated
  using ( target_user_id is null or target_user_id = (select auth.uid()) );

-- Permite que a Edge Function "send-push" (service_role) leia o nome salvo no perfil dos clientes
grant select on table public.user_records to service_role;
