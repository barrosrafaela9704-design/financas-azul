// Supabase Edge Function: jr-ai (Google Gemini ao vivo — rápido, fluido e humano!)
// No Supabase Dashboard: Edge Functions -> jr-ai -> Code (substitua tudo e clique em Deploy)
//
// Secret necessário em Edge Functions -> Secrets:
//   GEMINI_API_KEY = sua chave do Google AI Studio (https://aistudio.google.com/apikey)

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

async function callGemini(apiKey: string, model: string, payload: Record<string, unknown>, timeoutMs = 6500) {
  const genCfg: Record<string, unknown> = {
    ...(payload.generationConfig as Record<string, unknown>),
    maxOutputTokens: 1600
  };
  if (model.includes('2.5-flash') && !model.includes('lite')) {
    genCfg.thinkingConfig = { thinkingBudget: 0 };
  }
  const body = { ...payload, generationConfig: genCfg };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      }
    );
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const txt = parts
      .filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
      .map((p: { text: string }) => p.text)
      .join('')
      .trim();
    return {
      ok: res.ok && Boolean(txt),
      status: res.status,
      text: txt,
      error: data?.error?.message || ''
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      text: '',
      error: (err as Error)?.name === 'AbortError' ? 'timeout' : String((err as Error)?.message || err)
    };
  }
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
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const geminiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY não configurada nos Secrets do Supabase.' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { question, context, history } = await req.json();
    const systemPrompt =
      'Você é o JR Consultor, consultor financeiro pessoal do app JR Finance. Converse em português do Brasil de forma natural, calorosa, leve e objetiva — como um consultor de confiança conversando pelo WhatsApp. ' +
      'NÃO seja robótico: não repita a pergunta entre aspas, não force listas gigantes nem tópicos fixos, e adapte o tamanho da resposta à pergunta. ' +
      'Use os dados reais do cliente abaixo de forma orgânica e acolhedora. Quando o mês estiver no vermelho, traga alívio e caminhos práticos e realistas sem julgamento (incluindo pequenos hábitos como guardar R$ 10/semana quando fizer sentido). Termine sempre suas frases por completo e use **negrito** com moderação.\n\n' +
      'DADOS ATUAIS DO CLIENTE:\n' + String(context || 'Sem lançamentos ainda.');

    const rawHistory = Array.isArray(history) ? history.slice(-8) : [];
    const firstUserIdx = rawHistory.findIndex((m: { role: string }) => m.role === 'user');
    const cleanHistory = firstUserIdx >= 0 ? rawHistory.slice(firstUserIdx) : [];
    const contents = [
      ...cleanHistory.map((m: { role: string; text: string }) => ({
        role: m.role === 'ai' ? 'model' : 'user',
        parts: [{ text: String(m.text || '') }]
      })),
      { role: 'user', parts: [{ text: String(question || '') }] }
    ];

    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.72, maxOutputTokens: 1600 }
    };

    // Fastest non-thinking Gemini models first (~0.8s–1.5s)
    const models = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];
    const errors: string[] = [];

    for (const model of models) {
      const r = await callGemini(geminiKey, model, payload, 6500);
      if (r.ok) {
        return new Response(JSON.stringify({ reply: r.text, model }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      errors.push(`${model}(${r.status}): ${r.error || 'erro'}`);
      const low = String(r.error || '').toLowerCase();
      if (r.status === 401 || r.status === 403 || (r.status === 400 && (low.includes('api key') || low.includes('api_key')))) {
        break;
      }
    }

    return new Response(JSON.stringify({ error: errors.join(' | ').slice(0, 220) || 'Resposta vazia da IA' }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
