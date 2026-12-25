// Supabase Edge Function: ai-notify
// Avisos automáticos de vencimento (amanhã, hoje, venceu ontem) + check-in acolhedor com IA (Gemini).
// Envia via Web Push (tela bloqueada) E salva no sino dentro do app (public.app_notifications).
//
// No Supabase Dashboard: Edge Functions -> Deploy a new function -> Via Editor
// Nome da função: ai-notify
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

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

interface Tx {
  id: string;
  type: 'income' | 'expense';
  date?: string;
  amount?: number;
  description?: string;
  paid?: boolean;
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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminEmail = (Deno.env.get('ADMIN_EMAIL') ?? 'barros.rafaela@outlook.com').trim().toLowerCase();
    const cronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim();
    const geminiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

    // Auth: accept either valid CRON_SECRET header OR admin user JWT
    const reqCronSecret = (req.headers.get('x-cron-secret') ?? '').trim();
    let authorized = Boolean(cronSecret && reqCronSecret && reqCronSecret === cronSecret);

    if (!authorized) {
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
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? `mailto:${adminEmail}`;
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

    // Load all profiles, transactions, push subs, and auth metadata in parallel
    const [profilesRes, txRes, subsRes, usersRes, sentLogRes] = await Promise.all([
      adminClient.from('user_records').select('user_id, data').eq('store', 'settings').eq('id', 'user-profile'),
      adminClient.from('user_records').select('user_id, data').eq('store', 'transactions'),
      adminClient.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth'),
      adminClient.auth.admin.listUsers({ perPage: 200 }),
      adminClient.from('ai_notification_log').select('user_id, kind').eq('sent_date', today.iso)
    ]);

    const nameMap = new Map<string, string>();
    for (const u of usersRes.data?.users || []) {
      const m = String(u.user_metadata?.full_name || u.user_metadata?.name || '').trim();
      if (m) nameMap.set(u.id, firstNameOf(m));
    }
    for (const row of profilesRes.data || []) {
      const raw = (row as { user_id: string; data?: { value?: { name?: string }; name?: string } }).data || {};
      const p = raw.value && typeof raw.value === 'object' ? raw.value : raw;
      const fn = firstNameOf(String(p.name || ''));
      if (fn) nameMap.set(row.user_id, fn);
    }

    const txByUser = new Map<string, Tx[]>();
    for (const row of txRes.data || []) {
      const raw = (row as { user_id: string; data?: { value?: Tx } & Tx }).data || {};
      const tx = (raw.value && typeof raw.value === 'object' ? raw.value : raw) as Tx;
      if (!tx || !tx.date) continue;
      if (!txByUser.has(row.user_id)) txByUser.set(row.user_id, []);
      txByUser.get(row.user_id)!.push(tx);
    }

    const subsByUser = new Map<string, { id: string; endpoint: string; p256dh: string; auth: string }[]>();
    for (const s of subsRes.data || []) {
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id)!.push(s);
    }

    const alreadySent = new Set<string>();
    for (const l of sentLogRes.data || []) {
      alreadySent.add(`${l.user_id}|${l.kind}`);
    }

    const staleIds: string[] = [];
    const results: Array<{ userId: string; kind: string; title: string; body: string; pushSent: number; usedAI: boolean }> = [];

    for (const [userId, txs] of txByUser.entries()) {
      const firstName = nameMap.get(userId) || '';
      const prefix = firstName ? `${firstName}, ` : '';
      const unpaid = txs.filter((t) => t.type === 'expense' && !t.paid);

      const dueToday = unpaid.filter((t) => t.date === today.iso);
      const dueTomorrow = unpaid.filter((t) => t.date === tomorrow.iso);
      const overdueYday = unpaid.filter((t) => t.date === yesterday.iso);

      const candidateAlerts: Array<{ kind: string; title: string; body: string; prompt: string }> = [];

      if (dueToday.length && dueTomorrow.length && !alreadySent.has(`${userId}|due-combo`) && !alreadySent.has(`${userId}|due-today`)) {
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
      } else if (dueToday.length && !alreadySent.has(`${userId}|due-today`) && !alreadySent.has(`${userId}|due-combo`)) {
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
      } else if (dueTomorrow.length && !alreadySent.has(`${userId}|due-tomorrow`)) {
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
      } else if (overdueYday.length && !alreadySent.has(`${userId}|overdue-1d`)) {
        const sum = overdueYday.reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const listTxt = summarizeItems(overdueYday);
        candidateAlerts.push({
          kind: 'overdue-1d',
          title: `${prefix}um lembrete gentil de conta em aberto`,
          body: `${listTxt} (${brl(sum)}) venceu ontem (${yesterday.br}). Se já pagou, é só marcar como Pago!`,
          prompt: `Crie UMA notificação push muito gentil, acolhedora e zero cobrança/julgamento em português do Brasil (retorne JSON {"title":"...","body":"..."}). Nome: "${firstName || 'sem nome'}". Fato: ${listTxt} (${brl(sum)}) tinha vencimento ontem (${yesterday.br}) e ainda está em aberto. Diga com leveza que se já pagou é só marcar como Pago no app. Título até 48 chars, corpo até 140 chars.`
        });
      } else if (today.weekday === 'Mon' && !alreadySent.has(`${userId}|weekly-checkin`)) {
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

      if (!candidateAlerts.length) continue;
      const alert = candidateAlerts[0];
      const finalMsg = await polishWithGemini(geminiKey, alert.prompt, alert.title, alert.body);

      let pushSent = 0;
      if (!dryRun) {
        // Save in-app Bell notification for this specific user
        await adminClient.from('app_notifications').insert({
          title: finalMsg.title,
          body: finalMsg.body,
          target_user_id: userId
        });

        // Log deduplication so this user won't receive the same alert twice today
        await adminClient.from('ai_notification_log').upsert(
          { user_id: userId, kind: alert.kind, sent_date: today.iso },
          { onConflict: 'user_id,kind,sent_date' }
        );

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
    }

    if (staleIds.length && !dryRun) {
      await adminClient.from('push_subscriptions').delete().in('id', staleIds);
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
