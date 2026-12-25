-- JR Finance — Agendamento diário de notificações automáticas (Vencimentos + IA acolhedora)
-- Cole no SQL Editor do Supabase e clique em "Run".
--
-- IMPORTANTE ANTES DE RODAR:
--   1. Em Edge Functions -> Secrets, crie um Secret chamado: CRON_SECRET
--      (pode inventar uma senha forte qualquer, ex.: jr_finance_auto_2026_x9k2)
--   2. Substitua SUA_SENHA_CRON_SECRET abaixo pela MESMA senha que você colocou no Secret.
--   3. Certifique-se de que a Edge Function "ai-notify" já foi publicada (Deploy).

-- Tabela de controle para nunca enviar aviso repetido no mesmo dia para o mesmo cliente
create table if not exists public.ai_notification_log (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  sent_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, sent_date)
);

alter table public.ai_notification_log enable row level security;
revoke all on table public.ai_notification_log from anon;
revoke all on table public.ai_notification_log from authenticated;
grant select, insert, update, delete on table public.ai_notification_log to service_role;

-- Ativa extensões de agendamento e chamada HTTP no Supabase
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Remove agendamento anterior se existir (idempotente)
select cron.unschedule('jr-finance-ai-notify-daily')
where exists (
  select 1 from cron.job where jobname = 'jr-finance-ai-notify-daily'
);

-- Agenda todo dia às 09:00 de Brasília (12:00 UTC)
select cron.schedule(
  'jr-finance-ai-notify-daily',
  '0 12 * * *',
  $$
  select
    net.http_post(
      url := 'https://jiqtxmlkfaqsnjfevmzm.supabase.co/functions/v1/ai-notify',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', 'SUA_SENHA_CRON_SECRET'
      ),
      body := '{}'::jsonb
    ) as request_id;
  $$
);
