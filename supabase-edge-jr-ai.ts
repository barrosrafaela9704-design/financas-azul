// Supabase Edge Function OPCIONAL: jr-ai (Google Gemini gratuito!)
// Se você quiser respostas com IA generativa ao vivo (além do motor local inteligente):
// 1. Pegue uma chave gratuita em https://aistudio.google.com/apikey
// 2. Em Supabase -> Funções de Borda -> Segredos, adicione: GEMINI_API_KEY = sua_chave
// 3. Crie a função com nome: jr-ai e cole este código!

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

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

    const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY não configurada' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { question, context, history } = await req.json();
    const systemPrompt =
      'Você é o JR Consultor, o consultor financeiro pessoal do app JR Finance. Converse em português do Brasil de um jeito natural, leve, humano, inteligente e acolhedor — exatamente como uma conversa real com um especialista de confiança no WhatsApp ou no Gemini. ' +
      'NÃO seja robótico: não repita a pergunta do cliente entre aspas, não use sempre o mesmo modelo de tópicos, e varie o tom conforme o momento da conversa (respostas curtas para perguntas simples, análise mais completa quando pedirem). ' +
      'Use os dados financeiros reais do cliente abaixo de forma orgânica e só cite os números que realmente ajudam na resposta. ' +
      'Quando o cliente fechar no vermelho ou quiser juntar dinheiro, dê sugestões práticas, realistas e sem julgamento (inclusive começar com R$ 10 ou R$ 20 se o orçamento estiver apertado). Pode usar **negrito** com moderação para destacar valores.\n\n' +
      'PANORAMA ATUAL DO CLIENTE (JR Finance):\n' + String(context || 'Sem lançamentos registrados ainda.');

    const rawHistory = Array.isArray(history) ? history.slice(-10) : [];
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
      generationConfig: { temperature: 0.78, maxOutputTokens: 700 }
    };

    const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
    let reply = '';
    let lastErr = '';

    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiKey
          },
          body: JSON.stringify(payload)
        }
      );
      const data = await res.json().catch(() => ({}));
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (res.ok && txt) {
        reply = txt;
        break;
      }
      lastErr = `${model} (${res.status}): ${data?.error?.message || 'sem resposta'}`;
    }

    if (!reply) {
      return new Response(JSON.stringify({ error: lastErr || 'Resposta vazia da IA' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
