-- JR Finance — Agendamento diário de notificações automáticas (Vencimentos + IA acolhedora)
-- Cole no SQL Editor do Supabase e clique em "Run".
--
-- IMPORTANTE ANTES DE RODAR:
--   1. Em Edge Functions -> Secrets, crie um Secret chamado: CRON_SECRET
--      (invente uma senha longa exclusiva para o app, ex.: jr_finance_auto_2026_x9k2)
--   2. Nas Settings da Edge Function "swift-worker" (ai-notify), deixe "Verify JWT" DESLIGADO (OFF)
--      pois a autenticação do cron é feita pelo header x-cron-secret.
--   3. (Recomendado) Salve a mesma senha no Supabase Vault com o nome 'jr_cron_secret'
--      ou substitua SUA_SENHA_CRON_SECRET abaixo.

-- Tabela de controle para nunca enviar mais de 1 aviso por dia para o mesmo cliente
create table if not exists public.ai_notification_log (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  sent_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, sent_date)
);

-- Migração idempotente caso a tabela já exista com a restrição antiga (user_id, kind, sent_date)
delete from public.ai_notification_log a
using public.ai_notification_log b
where a.user_id = b.user_id
  and a.sent_date = b.sent_date
  and (a.created_at > b.created_at or (a.created_at = b.created_at and a.id > b.id));

alter table public.ai_notification_log
  drop constraint if exists ai_notification_log_user_id_kind_sent_date_key;

create unique index if not exists uq_ai_notification_log_user_date
  on public.ai_notification_log (user_id, sent_date);

alter table public.ai_notification_log enable row level security;
revoke all on table public.ai_notification_log from anon;
revoke all on table public.ai_notification_log from authenticated;
grant select, insert, update, delete on table public.ai_notification_log to service_role;

create index if not exists idx_ai_notification_log_sent_date
  on public.ai_notification_log (sent_date);

-- Ativa extensões de agendamento e chamada HTTP no Supabase
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Remove agendamento anterior se existir (idempotente)
select cron.unschedule('jr-finance-ai-notify-daily')
where exists (
  select 1 from cron.job where jobname = 'jr-finance-ai-notify-daily'
);

-- Agenda todo dia às 09:00 de Brasília (12:00 UTC) com timeout de 30s
select cron.schedule(
  'jr-finance-ai-notify-daily',
  '0 12 * * *',
  $$
  select
    net.http_post(
      url := 'https://jiqtxmlkfaqsnjfevmzm.supabase.co/functions/v1/swift-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', coalesce(
          (select decrypted_secret from vault.decrypted_secrets where name = 'jr_cron_secret' limit 1),
          'SUA_SENHA_CRON_SECRET'
        )
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    ) as request_id;
  $$
);
