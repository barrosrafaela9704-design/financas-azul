// Supabase Edge Function: send-push
// No Supabase Dashboard: Edge Functions -> send-push -> Code (substitua tudo e clique em Deploy)
//
// Secrets necessários em Edge Functions -> Secrets:
//   VAPID_PUBLIC_KEY  = sua chave pública VAPID
//   VAPID_PRIVATE_KEY = sua chave privada VAPID (NUNCA coloque no app!)
//   VAPID_SUBJECT     = mailto:barros.rafaela@outlook.com
//   ADMIN_EMAIL       = barros.rafaela@outlook.com
//
// Recursos:
//   - Personaliza {nome}, {saudacao} e {mes} para cada cliente (ex.: "Janaína, Feliz Natal!").
//   - Permite enviar para TODOS ou para um cliente específico (targetUserId).
//   - Salva cada envio em public.app_notifications para o sino dentro do app.
//   - action: "list-users" (apenas ADM) lista os clientes para o seletor no app.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const PT_MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function extractFirstName(rawName: string): string {
  const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const first = clean.split(' ')[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function inferGreetingFromName(rawName: string): string {
  const first = extractFirstName(rawName)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!first) return 'Olá';
  const maleNames = new Set([
    'lucas', 'matheus', 'mateus', 'nicolas', 'nikolas', 'marcos', 'jonas', 'elias',
    'tobias', 'isaias', 'messias', 'jose', 'joao', 'pedro', 'gabriel', 'rafael',
    'daniel', 'miguel', 'arthur', 'davi', 'heitor', 'bernardo', 'samuel', 'enzo',
    'thiago', 'tiago', 'bruno', 'felipe', 'filipe', 'guilherme', 'gustavo', 'henrique',
    'leonardo', 'rodrigo', 'eduardo', 'carlos', 'andre', 'marcelo', 'fernando',
    'ricardo', 'paulo', 'vinicius', 'vitor', 'victor', 'caio', 'igor', 'yuri',
    'alex', 'diego', 'douglas', 'fabio', 'junior', 'leandro', 'renan', 'samuel'
  ]);
  const femaleNames = new Set([
    'alice', 'beatriz', 'raquel', 'carol', 'caroline', 'karol', 'ingrid', 'ester',
    'esther', 'rute', 'ruth', 'noemi', 'iris', 'tais', 'thais', 'lilian', 'karen',
    'yasmin', 'iassmin', 'emily', 'nicole', 'isabel', 'isabelle', 'isabele', 'aline',
    'simone', 'denise', 'elaine', 'cristiane', 'viviane', 'regiane', 'rosane',
    'solange', 'luciane', 'tatiane', 'daiane', 'josiane', 'fabiane', 'mariane',
    'janaina', 'rafaela', 'maria', 'ana', 'julia', 'sofia', 'sophia', 'laura'
  ]);
  if (femaleNames.has(first)) return 'Bem-vinda';
  if (maleNames.has(first)) return 'Bem-vindo';
  if (first.endsWith('a')) return 'Bem-vinda';
  if (first.endsWith('o')) return 'Bem-vindo';
  return 'Olá';
}

function resolveGreeting(p: { sex?: string; greeting?: string }, name: string): string {
  if (p.sex === 'F') return 'Bem-vinda';
  if (p.sex === 'M') return 'Bem-vindo';
  if (p.sex === 'O') return 'Olá';
  if (p.greeting === 'Bem-vinda' || p.greeting === 'Bem-vindo') return p.greeting;
  return inferGreetingFromName(name);
}

function personalizeText(template: string, firstName: string, greeting: string): string {
  let text = String(template || '');
  const nowMonth = PT_MONTHS[new Date().getMonth()] || '';
  const greet = String(greeting || 'Olá').trim() || 'Olá';

  if (firstName) {
    text = text.replace(/\{nome\}/gi, firstName);
  } else {
    // Limpa pontuação órfã caso o cliente ainda não tenha preenchido o nome
    text = text
      .replace(/\{nome\}\s*[,!.:;–-]+\s*/gi, '')
      .replace(/\s*[,–-]+\s*\{nome\}/gi, '')
      .replace(/\s*\{nome\}\s*/gi, ' ');
  }

  text = text
    .replace(/\{saudacao\}/gi, greet)
    .replace(/\{mes\}/gi, nowMonth)
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,;:\s]+/, '')
    .trim();

  if (text && !firstName && text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminEmail = (Deno.env.get('ADMIN_EMAIL') ?? 'barros.rafaela@outlook.com').trim().toLowerCase();

    // 1. Validate caller JWT with Auth server
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user || !user.email) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    if (user.email.trim().toLowerCase() !== adminEmail) {
      return new Response(JSON.stringify({ error: 'Apenas a administradora pode enviar notificações.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const body = await req.json();

    // Helper: load profile names from user_records (real columns: user_id, store, id, data)
    const loadProfilesMap = async () => {
      const map = new Map<string, { name: string; firstName: string; greeting: string; sex: string }>();
      const { data: profiles, error: profErr } = await adminClient
        .from('user_records')
        .select('user_id, data')
        .eq('store', 'settings')
        .eq('id', 'user-profile');
      if (profErr) console.warn('send-push loadProfilesMap error:', profErr.message);

      for (const row of profiles || []) {
        const raw = (row as { user_id: string; data?: { value?: { name?: string; greeting?: string; sex?: string }; name?: string; greeting?: string; sex?: string } }).data || {};
        const p = (raw.value && typeof raw.value === 'object') ? raw.value : raw;
        const name = String(p.name || '').trim();
        const sex = String(p.sex || '').trim().toUpperCase();
        const greeting = resolveGreeting({ sex, greeting: String(p.greeting || '') }, name);
        map.set(row.user_id, {
          name,
          firstName: extractFirstName(name),
          greeting,
          sex
        });
      }
      return map;
    };

    // Action: list recipients for the admin dropdown
    if (body && body.action === 'list-users') {
      const profilesMap = await loadProfilesMap();
      const { data: subs } = await adminClient
        .from('push_subscriptions')
        .select('user_id');
      const pushUserIds = new Set((subs || []).map((s) => s.user_id));

      const { data: usersRes } = await adminClient.auth.admin.listUsers({ perPage: 200 });
      const users = (usersRes?.users || []).map((u) => {
        const prof = profilesMap.get(u.id);
        const metaName = String((u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || '').trim();
        const fullName = (prof && prof.name) || metaName || '';
        return {
          id: u.id,
          email: u.email || '',
          name: fullName,
          firstName: extractFirstName(fullName),
          hasPush: pushUserIds.has(u.id)
        };
      }).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'pt-BR'));

      return new Response(
        JSON.stringify({ users }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Read notification template payload
    const titleTemplate = String(body.title || 'Novo aviso').trim().slice(0, 100);
    const bodyTemplate = String(body.body || '').trim().slice(0, 260);
    const targetUserId = body.targetUserId && body.targetUserId !== 'all'
      ? String(body.targetUserId).trim()
      : null;

    if (!bodyTemplate) {
      return new Response(JSON.stringify({ error: 'Digite uma mensagem.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3. Save in public.app_notifications for the in-app Bell (even if user hasn't allowed Push!)
    let savedInApp = false;
    let inAppError = '';
    try {
      const { error: insErr } = await adminClient
        .from('app_notifications')
        .insert({
          title: titleTemplate,
          body: bodyTemplate,
          target_user_id: targetUserId
        });
      if (insErr) {
        inAppError = insErr.message;
      } else {
        savedInApp = true;
      }
    } catch (e) {
      inAppError = String((e as Error)?.message || e);
    }

    // 4. Configure VAPID
    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? `mailto:${adminEmail}`;
    if (!vapidPublic || !vapidPrivate) {
      return new Response(JSON.stringify({ error: 'Configure VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY nos Secrets.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

    // 5. Load matching subscriptions + client profile names
    let subsQuery = adminClient
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth');
    if (targetUserId) {
      subsQuery = subsQuery.eq('user_id', targetUserId);
    }
    const { data: subs, error: dbErr } = await subsQuery;
    if (dbErr) throw dbErr;

    const profilesMap = await loadProfilesMap();

    // Fallback to auth metadata for any user without profile name saved in user_records
    const fallbackMeta = new Map<string, { firstName: string; sex: string }>();
    const { data: usersRes } = await adminClient.auth.admin.listUsers({ perPage: 200 });
    for (const u of usersRes?.users || []) {
      const metaName = String((u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || '').trim();
      const metaSex = String((u.user_metadata && u.user_metadata.sex) || '').trim().toUpperCase();
      fallbackMeta.set(u.id, { firstName: extractFirstName(metaName), sex: metaSex });
    }

    let sent = 0;
    let lastError = '';
    const staleIds: string[] = [];

    await Promise.all(
      (subs || []).map(async (sub) => {
        const prof = profilesMap.get(sub.user_id);
        const meta = fallbackMeta.get(sub.user_id);
        const firstName = (prof && prof.firstName) || (meta && meta.firstName) || '';
        const sex = (prof && prof.sex) || (meta && meta.sex) || '';
        const greeting = resolveGreeting({ sex, greeting: prof && prof.greeting }, firstName);

        const personalTitle = personalizeText(titleTemplate, firstName, greeting) || 'Novo aviso';
        const personalBody = personalizeText(bodyTemplate, firstName, greeting);

        const payload = JSON.stringify({
          title: personalTitle,
          body: personalBody,
          url: './index.html',
          tag: `jr-finance-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        });

        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            payload
          );
          sent++;
        } catch (err) {
          const e = err as { statusCode?: number; body?: string; message?: string };
          const statusCode = e?.statusCode;
          lastError = `${statusCode || 'ERR'}: ${e?.body || e?.message || 'Falha ao enviar'}`.slice(0, 140);
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          }
        }
      })
    );

    if (staleIds.length) {
      await adminClient.from('push_subscriptions').delete().in('id', staleIds);
    }

    return new Response(
      JSON.stringify({
        sent,
        total: (subs || []).length,
        removed: staleIds.length,
        savedInApp,
        inAppError,
        profilesFound: profilesMap.size,
        lastError
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String((err as Error)?.message || err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
