// Supabase Edge Function: ai-notify
// Avisos automáticos de vencimento (amanhã, hoje, venceu ontem) + check-in acolhedor com IA (Gemini).
// Envia via Web Push (tela bloqueada) E salva no sino dentro do app (public.app_notifications).
//
// No Supabase Dashboard: Edge Functions -> Deploy a new function -> Via Editor
// Slug canônico da função: swift-worker (mesmo slug da URL em supabase-ai-notify-cron.sql)
//
// Secrets usados (já existentes + 1 opcional para o cron):
//   VAPID_PUBLIC_KEY  = já configurado
//   VAPID_PRIVATE_KEY = já configurado
//   VAPID_SUBJECT     = já configurado
//   ADMIN_EMAIL       = já configurado
//   GEMINI_API_KEY    = já configurado (opcional: se falhar, usa frases acolhedoras prontas!)
//   CRON_SECRET       = crie uma senha longa qualquer nos Secrets e use a mesma no pg_cron SQL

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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

interface Tx {
  id: string;
  type: 'income' | 'expense';
  date?: string;
  amount?: number;
  description?: string;
  paid?: boolean;
  isDemo?: boolean;
  categoryId?: string;
}

function getSPDateParts(offsetDays = 0) {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + offsetDays);
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short'
  }).format(now);
  const [, mm, dd] = iso.split('-');
  return { iso, br: `${dd}/${mm}`, weekday };
}

function firstNameOf(raw: string): string {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const f = clean.split(' ')[0];
  return f.charAt(0).toUpperCase() + f.slice(1);
}

function brl(val: number): string {
  return `R$ ${(Number(val) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

function summarizeItems(list: Tx[]): string {
  const names = list.slice(0, 3).map((t) => (t.description || 'Conta').trim());
  const extra = list.length > 3 ? ` e mais ${list.length - 3}` : '';
  return names.join(', ') + extra;
}

async function polishWithGemini(apiKey: string, draftPrompt: string, fallbackTitle: string, fallbackBody: string) {
  if (!apiKey) return { title: fallbackTitle, body: fallbackBody, usedAI: false };
  const models = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  for (const model of models) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: draftPrompt }] }],
            generationConfig: {
              temperature: 0.75,
              maxOutputTokens: 200,
              responseMimeType: 'application/json'
            }
          }),
          signal: ctrl.signal
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json().catch(() => ({}));
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = JSON.parse(raw);
      const title = String(parsed.title || '').trim().slice(0, 70);
      const body = String(parsed.body || '').trim().slice(0, 180);
      if (title && body) return { title, body, usedAI: true };
    } catch (_) {
      clearTimeout(timer);
    }
  }
  return { title: fallbackTitle, body: fallbackBody, usedAI: false };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const startedAt = Date.now();
  const AI_BUDGET_MS = 22_000;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminEmail = (Deno.env.get('ADMIN_EMAIL') ?? '').trim().toLowerCase();
    const cronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim();
    const geminiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

    // Auth: accept either valid CRON_SECRET header (constant-time) OR admin user JWT
    const reqCronSecret = (req.headers.get('x-cron-secret') ?? '').trim();
    let authorized = Boolean(cronSecret && reqCronSecret && safeEqual(reqCronSecret, cronSecret));

    if (!authorized && adminEmail) {
      const authHeader = req.headers.get('Authorization') || '';
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } }
      });
      const { data: { user } } = await userClient.auth.getUser();
      if (user?.email && user.email.trim().toLowerCase() === adminEmail) {
        authorized = true;
      }
    }

    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? (adminEmail ? `mailto:${adminEmail}` : 'mailto:contato@jrfinance.app');
    if (vapidPublic && vapidPrivate) {
      webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const bodyOpts = await req.json().catch(() => ({}));
    const dryRun = Boolean(bodyOpts?.dryRun);

    const today = getSPDateParts(0);
    const tomorrow = getSPDateParts(1);
    const yesterday = getSPDateParts(-1);
    const curMonth = today.iso.slice(0, 7);

    // Paginated loaders so 1000-row PostgREST cap & listUsers cap never truncate clients!
    const fetchAllProfiles = async () => {
      const all: Array<{ user_id: string; data?: Record<string, unknown> }> = [];
      let offset = 0;
      while (true) {
        const { data, error } = await adminClient
          .from('user_records')
          .select('user_id, data')
          .eq('store', 'settings')
          .eq('id', 'user-profile')
          .order('user_id', { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return all;
    };

    const fetchRelevantTxs = async () => {
      const all: Array<{ user_id: string; data?: Record<string, unknown> }> = [];
      let offset = 0;
      while (true) {
        let q = adminClient
          .from('user_records')
          .select('user_id, data')
          .eq('store', 'transactions')
          .order('user_id', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        // On non-Mondays, we only need yesterday/today/tomorrow! On Mondays, include current month via indexable range.
        if (today.weekday !== 'Mon') {
          q = q.in('data->>date', [yesterday.iso, today.iso, tomorrow.iso]);
        } else {
          const monthStart = `${curMonth}-01`;
          const monthEnd = `${curMonth}-31`;
          q = q.or(`data->>date.in.(${yesterday.iso},${today.iso},${tomorrow.iso}),and(data->>date.gte.${monthStart},data->>date.lte.${monthEnd})`);
        }
        const { data, error } = await q;
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return all;
    };

    const fetchAllSubs = async () => {
      const all: Array<{ id: string; user_id: string; endpoint: string; p256dh: string; auth: string }> = [];
      let offset = 0;
      while (true) {
        const { data, error } = await adminClient
          .from('push_subscriptions')
          .select('id, user_id, endpoint, p256dh, auth')
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return all;
    };

    const listAllAuthUsers = async () => {
      const all: Array<{ id: string; user_metadata?: Record<string, unknown> }> = [];
      let page = 1;
      while (true) {
        const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const batch = data?.users || [];
        if (!batch.length) break;
        all.push(...batch);
        if (batch.length < 1000) break;
        page += 1;
      }
      return all;
    };

    const fetchSentLogToday = async () => {
      const all: Array<{ user_id: string; kind: string }> = [];
      let offset = 0;
      while (true) {
        const { data, error } = await adminClient
          .from('ai_notification_log')
          .select('user_id, kind')
          .eq('sent_date', today.iso)
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (error) throw error;
        if (!data || !data.length) break;
        all.push(...data);
        if (data.length < 1000) break;
        offset += 1000;
      }
      return all;
    };

    const [profilesRows, txRows, subsRows, authUsers, sentLogRows] = await Promise.all([
      fetchAllProfiles(),
      fetchRelevantTxs(),
      fetchAllSubs(),
      listAllAuthUsers(),
      fetchSentLogToday()
    ]);

    const nameMap = new Map<string, string>();
    for (const u of authUsers) {
      const m = String(u.user_metadata?.full_name || u.user_metadata?.name || '').trim();
      if (m) nameMap.set(u.id, firstNameOf(m));
    }
    for (const row of profilesRows) {
      const raw = (row as { user_id: string; data?: { value?: { name?: string }; name?: string } }).data || {};
      const p = raw.value && typeof raw.value === 'object' ? raw.value : raw;
      const fn = firstNameOf(String(p.name || ''));
      if (fn) nameMap.set(row.user_id, fn);
    }

    const txByUser = new Map<string, Tx[]>();
    for (const row of txRows) {
      const raw = (row as { user_id: string; data?: { value?: Tx } & Tx }).data || {};
      const tx = (raw.value && typeof raw.value === 'object' ? raw.value : raw) as Tx;
      // Skip invalid or demo transactions so clients never get real reminders for sample data!
      if (!tx || !tx.date || tx.isDemo) continue;
      if (!txByUser.has(row.user_id)) txByUser.set(row.user_id, []);
      txByUser.get(row.user_id)!.push(tx);
    }

    const subsByUser = new Map<string, { id: string; endpoint: string; p256dh: string; auth: string }[]>();
    for (const s of subsRows) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id)!.push(s);
    }

    const alreadySentUsers = new Set<string>();
    for (const l of sentLogRows) {
      alreadySentUsers.add(l.user_id);
    }

    const staleIds: string[] = [];
    const results: Array<{ userId: string; kind: string; title: string; body: string; pushSent: number; usedAI: boolean }> = [];

    const entries = Array.from(txByUser.entries());
    const CONCURRENCY = 5;

    const processUser = async ([userId, txs]: [string, Tx[]]) => {
      if (alreadySentUsers.has(userId)) return;
      const firstName = nameMap.get(userId) || '';
      const prefix = firstName ? `${firstName}, ` : '';
      const unpaid = txs.filter((t) => t.type === 'expense' && !t.paid);

      const dueToday = unpaid.filter((t) => t.date === today.iso);
      const dueTomorrow = unpaid.filter((t) => t.date === tomorrow.iso);
      const overdueYday = unpaid.filter((t) => t.date === yesterday.iso);

      const candidateAlerts: Array<{ kind: string; title: string; body: string; prompt: string }> = [];

      if (dueToday.length && dueTomorrow.length) {
        const sumToday = dueToday.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const sumTom = dueTomorrow.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const listToday = summarizeItems(dueToday);
        const listTom = summarizeItems(dueTomorrow);
        candidateAlerts.push({
          kind: 'due-combo',
          title: `${prefix}lembretes de hoje e amanhã`,
          body: `Hoje (${today.br}): ${listToday} (${brl(sumToday)}). Amanhã (${tomorrow.br}): ${listTom} (${brl(sumTom)}). Já deixa tudo no radar!`,
          prompt: `Crie UMA notificação push curta, humana, calorosa e super clara em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome: "${firstName || 'sem nome'}". Fatos: HOJE (${today.br}) vence ${listToday} (${brl(sumToday)}) E AMANHÃ (${tomorrow.br}) vence ${listTom} (${brl(sumTom)}). Junte os dois em UMA mensagem organizada e acolhedora. Título até 48 chars (com o nome se houver), corpo até 160 chars.`
        });
      } else if (dueToday.length) {
        const sum = dueToday.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const listTxt = summarizeItems(dueToday);
        candidateAlerts.push({
          kind: 'due-today',
          title: dueToday.length === 1
            ? `${prefix}hoje vence ${dueToday[0].description || 'uma conta'}`
            : `${prefix}${dueToday.length} contas vencem hoje`,
          body: `${listTxt} — total de ${brl(sum)}. Quando pagar, é só dar o check lá no app!`,
          prompt: `Crie UMA notificação push curta, humana, calorosa e sem julgamento em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome da cliente: "${firstName || 'sem nome'}". Fato: HOJE (${today.br}) vencem ${dueToday.length} conta(s): ${listTxt}, somando ${brl(sum)}. Título até 48 chars (comece com o nome se houver), corpo até 140 chars lembrando com carinho de dar o check quando pagar.`
        });
      } else if (dueTomorrow.length) {
        const sum = dueTomorrow.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const listTxt = summarizeItems(dueTomorrow);
        candidateAlerts.push({
          kind: 'due-tomorrow',
          title: dueTomorrow.length === 1
            ? `${prefix}amanhã vence ${dueTomorrow[0].description || 'uma conta'}`
            : `${prefix}${dueTomorrow.length} contas vencem amanhã`,
          body: `${listTxt} (${brl(sum)}) para ${tomorrow.br}. Já deixa no seu radar para ficar tranquila!`,
          prompt: `Crie UMA notificação push curta, leve e acolhedora em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome: "${firstName || 'sem nome'}". Fato: AMANHÃ (${tomorrow.br}) vencem ${dueTomorrow.length} conta(s): ${listTxt}, total ${brl(sum)}. Título até 48 chars (com o nome se houver), corpo até 140 chars.`
        });
      } else if (overdueYday.length) {
        const sum = overdueYday.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const listTxt = summarizeItems(overdueYday);
        candidateAlerts.push({
          kind: 'overdue-1d',
          title: `${prefix}um lembrete gentil de conta em aberto`,
          body: `${listTxt} (${brl(sum)}) venceu ontem (${yesterday.br}). Se já pagou, é só marcar como Pago!`,
          prompt: `Crie UMA notificação push muito gentil, acolhedora e zero cobrança/julgamento em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome: "${firstName || 'sem nome'}". Fato: ${listTxt} (${brl(sum)}) tinha vencimento ontem (${yesterday.br}) e ainda está em aberto. Diga com leveza que se já pagou é só marcar como Pago no app. Título até 48 chars, corpo até 140 chars.`
        });
      } else if (today.weekday === 'Mon') {
        const mTxs = txs.filter((t) => t.date && t.date.startsWith(curMonth));
        const openSum = mTxs.filter((t) => t.type === 'expense' && !t.paid).reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const incSum = mTxs.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const expSum = mTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const bal = incSum - expSum;
        if (mTxs.length > 0) {
          candidateAlerts.push({
            kind: 'weekly-checkin',
            title: `${prefix}uma ótima semana para você ✨`,
            body: openSum > 0
              ? `Você ainda tem ${brl(openSum)} em aberto neste mês. Um passo de cada vez e tudo se organiza!`
              : `Suas contas do mês estão em dia! Que tal guardar nem que seja R$ 10 essa semana?`,
            prompt: `Crie UMA notificação push acolhedora e motivadora de segunda-feira em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome: "${firstName || 'sem nome'}". Resumo real do mês: entradas ${brl(incSum)}, saídas ${brl(expSum)}, previsão ${brl(bal)}, em aberto ${brl(openSum)}. Título até 48 chars, corpo até 140 chars, humano e encorajador.`
          });
        }
      }

      if (!candidateAlerts.length) return;
      const alert = candidateAlerts[0];

      // Atomic deduplication BEFORE saving notification or sending push!
      if (!dryRun) {
        const { error: logErr } = await adminClient
          .from('ai_notification_log')
          .insert({ user_id: userId, kind: alert.kind, sent_date: today.iso });
        if (logErr) {
          if (logErr.code === '23505') {
            // Unique violation (user_id, sent_date): this user already received an alert today
            return;
          }
          console.error(`[ai-notify] Falha ao gravar ai_notification_log para ${userId}:`, logErr.code, logErr.message);
          return;
        }
      }

      const useGemini = Boolean(geminiKey) && (Date.now() - startedAt) < AI_BUDGET_MS;
      const finalMsg = useGemini
        ? await polishWithGemini(geminiKey, alert.prompt, alert.title, alert.body)
        : { title: alert.title, body: alert.body, usedAI: false };

      let pushSent = 0;
      if (!dryRun) {
        // Save in-app Bell notification for this specific user
        const { error: notifErr } = await adminClient.from('app_notifications').insert({
          title: finalMsg.title,
          body: finalMsg.body,
          target_user_id: userId
        });
        if (notifErr) {
          console.error(`[ai-notify] Falha ao salvar app_notifications para ${userId}:`, notifErr.code, notifErr.message);
        }

        // Send Web Push to all active devices of this user
        const userSubs = subsByUser.get(userId) || [];
        if (vapidPublic && vapidPrivate && userSubs.length) {
          const payload = JSON.stringify({
            title: finalMsg.title,
            body: finalMsg.body,
            url: './index.html',
            tag: `jr-ai-${alert.kind}-${today.iso}`
          });
          await Promise.all(userSubs.map(async (sub) => {
            try {
              await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                payload
              );
              pushSent++;
            } catch (err) {
              const sc = (err as { statusCode?: number })?.statusCode;
              if (sc === 404 || sc === 410) staleIds.push(sub.id);
            }
          }));
        }
      }

      results.push({
        userId,
        kind: alert.kind,
        title: finalMsg.title,
        body: finalMsg.body,
        pushSent,
        usedAI: finalMsg.usedAI
      });
    };

    for (let i = 0; i < entries.length; i += CONCURRENCY) {
      const chunk = entries.slice(i, i + CONCURRENCY);
      await Promise.all(chunk.map(processUser));
    }

    if (staleIds.length && !dryRun) {
      const DELETE_BATCH = 100;
      for (let i = 0; i < staleIds.length; i += DELETE_BATCH) {
        const chunk = staleIds.slice(i, i + DELETE_BATCH);
        const { error: delErr } = await adminClient
          .from('push_subscriptions')
          .delete()
          .in('id', chunk);
        if (delErr) {
          console.error('[ai-notify] Falha ao remover inscrições expiradas:', delErr.code, delErr.message);
        }
      }
    }

    return new Response(
      JSON.stringify({ ok: true, date: today.iso, dryRun, notified: results.length, removedStale: staleIds.length, results }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
