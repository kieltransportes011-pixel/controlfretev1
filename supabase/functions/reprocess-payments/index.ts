
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getPremiumUntil, getPaidTier } from '../_shared/pricing.ts';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        // 0. Require an authenticated admin caller before touching anything
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_ANON_KEY') ?? '',
            { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } }
        );

        const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
        if (authError || !user) {
            return new Response(JSON.stringify({ error: 'Não autenticado.' }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 401,
            });
        }

        const { data: callerProfile, error: callerError } = await supabaseClient
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single();

        if (callerError || callerProfile?.role !== 'admin') {
            return new Response(JSON.stringify({ error: 'Acesso restrito a administradores.' }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 403,
            });
        }

        // Usa uma secret key dedicada em vez da "default" (SUPABASE_SERVICE_ROLE_KEY),
        // pra não depender de uma credencial compartilhada com outras funções.
        const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
        const supabase = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            secretKeys['controlfrete_1_0'] ?? ''
        );

        // 1. Fetch approved payments from history that might have been missed or need check
        // Actually, the user wants: "Consult approved payments, validate if user is FREE, reprocess".

        // We can fetch the last 50 approved payments.
        const { data: payments, error: paymentsError } = await supabase
            .from('payment_history')
            .select('*')
            .eq('status', 'approved')
            .order('created_at', { ascending: false })
            .limit(50);

        if (paymentsError) throw paymentsError;

        const results = [];

        for (const payment of payments) {
            const userId = payment.user_id;

            // Check user status
            const { data: user, error: userError } = await supabase
                .from('profiles')
                .select('is_premium, plano')
                .eq('id', userId)
                .single();

            if (userError) {
                console.error(`Error fetching profile ${userId}:`, userError);
                continue;
            }

            if (!user.is_premium || user.plano !== 'pro') {
                console.log(`User ${userId} found with APPROVED payment but FREE plan. Fix it.`);

                // Mensal = 1 mês, anual = 1 ano, contando da aprovação.
                // Se o prazo desse pagamento já acabou, não reativa.
                const premiumUntil = getPremiumUntil(payment.metadata);
                if (premiumUntil.getTime() < Date.now()) {
                    results.push({ userId, status: 'expired', until: premiumUntil.toISOString() });
                    continue;
                }

                // Fix User

                const { error: updateError } = await supabase.from('profiles').update({
                    is_premium: true,
                    plano: 'pro',
                    status_assinatura: 'ativa',
                    premium_until: premiumUntil.toISOString(),
                    // PRO Entregas (ou upgrade): o gestor de rotas vale o mesmo prazo.
                    ...(getPaidTier(payment.metadata) !== 'pro' ? { rotas_until: premiumUntil.toISOString() } : {}),
                    last_payment_id: payment.payment_id
                }).eq('id', userId);

                if (updateError) {
                    results.push({ userId, status: 'failed', error: updateError.message });
                } else {
                    results.push({ userId, status: 'repaired' });
                }
            } else {
                results.push({ userId, status: 'ok' });
            }
        }

        return new Response(
            JSON.stringify({ message: "Reprocessing complete", results }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );

    } catch (error) {
        return new Response(
            JSON.stringify({ error: error.message }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 },
        );
    }
});
