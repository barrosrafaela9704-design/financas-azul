// Supabase Edge Function: send-push
// No Supabase Dashboard: Edge Functions -> Deploy a new function -> Via Editor
// Nome da função: send-push
//
// Secrets necessários em Edge Functions -> Secrets:
//   VAPID_PUBLIC_KEY  = sua chave pública VAPID
//   VAPID_PRIVATE_KEY = sua chave privada VAPID (NUNCA coloque no app!)
//   VAPID_SUBJECT     = mailto:barros.rafaela@outlook.com
//   ADMIN_EMAIL       = barros.rafaela@outlook.com
//
// (SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já existem automaticamente no Supabase.)

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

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

    // 2. Read notification payload
    const body = await req.json();
    const title = String(body.title || 'JR Finance').trim().slice(0, 80);
    const message = String(body.body || '').trim().slice(0, 240);
    if (!message) {
      return new Response(JSON.stringify({ error: 'Digite uma mensagem.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3. Configure VAPID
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

    // 4. Load all subscriptions using service_role (server-only)
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: subs, error: dbErr } = await adminClient
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth');
    if (dbErr) throw dbErr;

    const payload = JSON.stringify({
      title,
      body: message,
      url: './index.html'
    });

    let sent = 0;
    let lastError = '';
    const staleIds: string[] = [];

    await Promise.all(
      (subs || []).map(async (sub) => {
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
      JSON.stringify({ sent, total: (subs || []).length, removed: staleIds.length, lastError }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String((err as Error)?.message || err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
