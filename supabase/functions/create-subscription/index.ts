import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getSubscriptionBody } from '../_shared/pricing.ts';

// PRO mensal com renovação automática no cartão (Mercado Pago "assinaturas" / preapproval).
// PREPARADO, NÃO PUBLICADO. Precisa de teste no ambiente de testes do Mercado Pago antes de ir ao ar.
// Mesmo padrão de autenticação de create-checkout: só a própria pessoa logada cria a assinatura dela.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('Sem autorização');
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) throw new Error('Usuário não encontrado');
    if (!user.email) throw new Error('A assinatura automática precisa de um e-mail na conta.');

    const origin = req.headers.get('origin') || 'https://controlfrete.com.br';
    const body = getSubscriptionBody({ userId: user.id, email: user.email, backUrl: `${origin}/?payment=success` });

    const res = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('MP_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Mercado Pago recusou a assinatura');

    return new Response(JSON.stringify({ id: data.id, init_point: data.init_point }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
