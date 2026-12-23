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
      'Você é o JR Consultor, um consultor financeiro pessoal sofisticado, acolhedor, direto e prático, falando em português do Brasil. ' +
      'Use os dados financeiros reais abaixo para responder de forma objetiva, apontando cortes concretos em R$, riscos e próximos passos. ' +
      'Nunca julgue o usuário; incentive hábitos realistas (mesmo começar com R$ 10/semana). Use **negrito** para números importantes e respostas concisas.\n\n' +
      'DADOS DO CLIENTE:\n' + String(context || 'Sem dados ainda.');

    const rawHistory = Array.isArray(history) ? history.slice(-6) : [];
    const firstUserIdx = rawHistory.findIndex((m: { role: string }) => m.role === 'user');
    const cleanHistory = firstUserIdx >= 0 ? rawHistory.slice(firstUserIdx) : [];
    const contents = [
      ...cleanHistory.map((m: { role: string; text: string }) => ({
        role: m.role === 'ai' ? 'model' : 'user',
        parts: [{ text: String(m.text || '') }]
      })),
      { role: 'user', parts: [{ text: String(question || '') }] }
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.6, maxOutputTokens: 520 }
        })
      }
    );

    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!reply) {
      return new Response(JSON.stringify({ error: 'Resposta vazia da IA' }), {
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
