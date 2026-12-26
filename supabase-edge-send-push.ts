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

const ALLOWED_ORIGINS = new Set([
  'https://financas-azul.vercel.app'
]);

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowOrigin = (ALLOWED_ORIGINS.has(origin) || isLocal) ? origin : 'https://financas-azul.vercel.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSPMonthName(): string {
  const mStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    month: '2-digit'
  }).format(new Date());
  const idx = Math.max(0, Math.min(11, parseInt(mStr, 10) - 1));
  return PT_MONTHS[idx] || '';
}

function getSPGreeting(): string {
  try {
    const hStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const hour = parseInt(hStr, 10) % 24;
    if (hour >= 5 && hour < 12) return 'Bom dia';
    if (hour >= 12 && hour < 18) return 'Boa tarde';
    return 'Boa noite';
  } catch (_) {
    return 'Olá';
  }
}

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

function personalizeText(template: string, firstName: string, greeting: string, monthName?: string): string {
  let text = String(template || '');
  const nowMonth = monthName || getSPMonthName();
  const rawGreet = String(greeting || '').trim();
  const greet = (!rawGreet || /^bem-?vind[oa]$/i.test(rawGreet)) ? getSPGreeting() : rawGreet;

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
  const corsHeaders = getCorsHeaders(req);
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
    const adminEmail = (Deno.env.get('ADMIN_EMAIL') ?? '').trim().toLowerCase();
    if (!adminEmail) {
      return new Response(JSON.stringify({ error: 'ADMIN_EMAIL não configurado nos Secrets.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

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
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return new Response(JSON.stringify({ error: 'Requisição inválida.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Paginated helpers so PostgREST 1000-row cap and listUsers cap never truncate clients!
    const fetchAllProfiles = async () => {
      const all: Array<{ user_id: string; data?: Record<string, unknown> }> = [];
      let offset = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await adminClient
          .from('user_records')
          .select('user_id, data')
          .eq('store', 'settings')
          .eq('id', 'user-profile')
          .order('user_id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < pageSize) break;
        offset += pageSize;
      }
      return all;
    };

    const fetchAllSubs = async (onlyUserId?: string | null) => {
      const all: Array<{ id: string; user_id: string; endpoint: string; p256dh: string; auth: string }> = [];
      let offset = 0;
      const pageSize = 1000;
      while (true) {
        let q = adminClient
          .from('push_subscriptions')
          .select('id, user_id, endpoint, p256dh, auth')
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (onlyUserId) q = q.eq('user_id', onlyUserId);
        const { data, error } = await q;
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < pageSize) break;
        offset += pageSize;
      }
      return all;
    };

    const listAllAuthUsers = async () => {
      const all: Array<{ id: string; email?: string; user_metadata?: Record<string, unknown> }> = [];
      let page = 1;
      const perPage = 1000;
      while (true) {
        const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
        if (error) throw error;
        const batch = data?.users || [];
        if (!batch.length) break;
        all.push(...batch);
        if (batch.length < perPage) break;
        page += 1;
      }
      return all;
    };

    // Helper: load profile names from user_records (real columns: user_id, store, id, data)
    const loadProfilesMap = async () => {
      const map = new Map<string, { name: string; firstName: string; greeting: string; sex: string }>();
      const profiles = await fetchAllProfiles();

      for (const row of profiles) {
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
    if (body.action === 'list-users') {
      const [profilesMap, subs, authUsers] = await Promise.all([
        loadProfilesMap(),
        fetchAllSubs(null),
        listAllAuthUsers()
      ]);
      const pushUserIds = new Set(subs.map((s) => s.user_id));

      const users = authUsers.map((u) => {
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

    // 2. Read & validate notification template payload BEFORE any DB write!
    const spMonth = getSPMonthName();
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
    if (targetUserId && !UUID_RE.test(targetUserId)) {
      return new Response(JSON.stringify({ error: 'Destinatário inválido.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3. Validate VAPID BEFORE inserting in app_notifications (prevents duplicate bell rows on 500!)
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

    // 4. Save in public.app_notifications with {mes} already resolved in America/Sao_Paulo time
    let savedInApp = false;
    let inAppError = '';
    try {
      const { error: insErr } = await adminClient
        .from('app_notifications')
        .insert({
          title: titleTemplate.replace(/\{mes\}/gi, spMonth),
          body: bodyTemplate.replace(/\{mes\}/gi, spMonth),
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

    // 5. Load matching subscriptions + client profile names (paginated)
    const [subs, profilesMap, authUsers] = await Promise.all([
      fetchAllSubs(targetUserId),
      loadProfilesMap(),
      listAllAuthUsers()
    ]);

    // Fallback to auth metadata for any user without profile name saved in user_records
    const fallbackMeta = new Map<string, { firstName: string; sex: string }>();
    for (const u of authUsers) {
      const metaName = String((u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || '').trim();
      const metaSex = String((u.user_metadata && u.user_metadata.sex) || '').trim().toUpperCase();
      fallbackMeta.set(u.id, { firstName: extractFirstName(metaName), sex: metaSex });
    }

    let sent = 0;
    let lastError = '';
    const staleIds: string[] = [];
    const PUSH_CONCURRENCY = 10;

    let nextIdx = 0;
    const workerCount = Math.min(PUSH_CONCURRENCY, subs.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextIdx < subs.length) {
          const sub = subs[nextIdx++];
          const prof = profilesMap.get(sub.user_id);
          const meta = fallbackMeta.get(sub.user_id);
          const firstName = (prof && prof.firstName) || (meta && meta.firstName) || '';
          const sex = (prof && prof.sex) || (meta && meta.sex) || '';
          const greeting = getSPGreeting();

          const personalTitle = personalizeText(titleTemplate, firstName, greeting, spMonth) || 'Novo aviso';
          const personalBody = personalizeText(bodyTemplate, firstName, greeting, spMonth);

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
        }
      })
    );

    if (staleIds.length) {
      const DELETE_BATCH = 100;
      for (let i = 0; i < staleIds.length; i += DELETE_BATCH) {
        const chunk = staleIds.slice(i, i + DELETE_BATCH);
        const { error: delErr } = await adminClient
          .from('push_subscriptions')
          .delete()
          .in('id', chunk);
        if (delErr) {
          console.error('[send-push] Falha ao remover inscrições expiradas:', delErr.code, delErr.message);
        }
      }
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
