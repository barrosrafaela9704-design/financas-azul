// Supabase Edge Function: jr-ai (Google Gemini ao vivo — resposta rápida ~1s!)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

async function callGemini(apiKey: string, model: string, payload: Record<string, unknown>) {
  const body = model.includes('2.5-flash') && !model.includes('lite')
    ? {
        ...payload,
        generationConfig: {
          ...(payload.generationConfig as Record<string, unknown>),
          thinkingConfig: { thinkingBudget: 0 }
        }
      }
    : payload;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json().catch(() => ({}));
  const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return { ok: res.ok && Boolean(txt), status: res.status, text: txt, error: data?.error?.message || '' };
}

async function discoverModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': apiKey }
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.models || [])
      .filter((m: { name?: string; supportedGenerationMethods?: string[] }) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        typeof m.name === 'string' &&
        m.name.includes('gemini') &&
        !m.name.includes('tts') &&
        !m.name.includes('image') &&
        !m.name.includes('embedding') &&
        !m.name.includes('audio')
      )
      .map((m: { name: string }) => m.name.replace(/^models\//, ''));
  } catch (_) {
    return [];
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
      generationConfig: { temperature: 0.78, maxOutputTokens: 520 }
    };

    // Fast path: try current fast models directly (no extra discovery round-trip!)
    const fastModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest'];
    const errors: string[] = [];
    let tried = new Set<string>();

    for (const model of fastModels) {
      tried.add(model);
      const r = await callGemini(geminiKey, model, payload);
      if (r.ok) {
        return new Response(JSON.stringify({ reply: r.text, model }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      errors.push(`${model}(${r.status}): ${r.error || 'erro'}`);
      // If key itself is invalid (401/403), don't waste time retrying
      if (r.status === 401 || r.status === 403) break;
    }

    // Fallback: auto-discover any other live Gemini model on this key
    if (!errors[0]?.includes('(401)') && !errors[0]?.includes('(403)')) {
      const discovered = await discoverModels(geminiKey);
      for (const model of discovered) {
        if (tried.has(model)) continue;
        tried.add(model);
        const r = await callGemini(geminiKey, model, payload);
        if (r.ok) {
          return new Response(JSON.stringify({ reply: r.text, model }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        errors.push(`${model}(${r.status}): ${r.error || 'erro'}`);
        if (tried.size >= 5) break;
      }
    }

    return new Response(JSON.stringify({ error: errors[0] || 'Resposta vazia da IA' }), {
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
