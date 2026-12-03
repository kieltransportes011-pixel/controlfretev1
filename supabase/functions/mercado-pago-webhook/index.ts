
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { MercadoPagoConfig, Payment } from 'npm:mercadopago';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getPaidPlan, getPaidTier, getApprovedProfileUpdate, subscriptionProfileUpdate } from '../_shared/pricing.ts';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Access Token (with Env fallback)
const MP_ACCESS_TOKEN = Deno.env.get('MP_ACCESS_TOKEN')!;

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const url = new URL(req.url);
        const topic = url.searchParams.get('topic') || url.searchParams.get('type');
        const id = url.searchParams.get('id') || url.searchParams.get('data.id');

        // Handle body if present
        const body = await req.json().catch(() => ({}));
        const paymentId = body.data?.id || body.id || id;
        const type = body.type || topic;

        console.log("Webhook Received:", { type, paymentId });

        // Assinatura mensal automática: o Mercado Pago avisa quando ela é criada, pausada ou cancelada.
        // Só guarda a situação no perfil. O PRO continua sendo liberado pelo pagamento aprovado (abaixo).
        if ((type === 'subscription_preapproval' || type === 'preapproval') && paymentId) {
            const res = await fetch(`https://api.mercadopago.com/preapproval/${paymentId}`, { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` } });
            const pre = await res.json();
            if (res.ok && pre?.external_reference) {
                const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
                const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', secretKeys['controlfrete_1_0'] ?? '');
                const { error } = await supabase.from('profiles').update(subscriptionProfileUpdate(pre)).eq('id', pre.external_reference);
                if (error) console.error('Erro ao salvar assinatura:', error);
            }
            return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
        }

        if (type === 'payment' && paymentId) {
            const client = new MercadoPagoConfig({ accessToken: MP_ACCESS_TOKEN });
            const payment = new Payment(client);

            // Verify payment status with MP
            try {
                const paymentData = await payment.get({ id: paymentId });
                console.log(`Payment Status: ${paymentData.status}, Ref: ${paymentData.external_reference}`);

                const paymentStatus = paymentData.status;
                let userId = paymentData.external_reference || paymentData.metadata?.user_id;

                // Cobrança da assinatura automática sem referência: acha a pessoa pela assinatura.
                if (!userId && paymentData.metadata?.preapproval_id) {
                    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
                    const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', keys['controlfrete_1_0'] ?? '');
                    const { data: owner } = await sb.from('profiles').select('id').eq('subscription_id', paymentData.metadata.preapproval_id).maybeSingle();
                    userId = owner?.id;
                }

                if (!userId) {
                    console.error("No User ID found in payment reference/metadata.");
                    return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
                }

                // Initialize Supabase Admin Client (secret key dedicada, não a "default")
                const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
                const dedicatedKey = secretKeys['controlfrete_1_0'] ?? '';
                const supabase = createClient(
                    Deno.env.get('SUPABASE_URL') ?? '',
                    dedicatedKey
                );

                // 0. Como o perfil estava ANTES deste pagamento. O gatilho do banco
                // (handle_payment_approved) muda o premium_until assim que o pagamento
                // entra no histórico; o PRO Entregas precisa da data anterior.
                // Só para pagamentos do PRO Entregas: o PRO comum segue igual a antes.
                const paidTier = getPaidTier(paymentData);
                let previousProfile: { premium_until?: string | null; rotas_until?: string | null } | null = null;
                if (paidTier !== 'pro') {
                    const { data: prev } = await supabase
                        .from('profiles')
                        .select('premium_until, rotas_until')
                        .eq('id', userId)
                        .maybeSingle();
                    previousProfile = prev ?? null;
                }

                // 1. Idempotency Check & History Log
                // Check if this payment is already recorded as approved in HISTORY
                const { data: existingPayment } = await supabase
                    .from('payment_history')
                    .select('status, user_id')
                    .eq('payment_id', paymentId.toString())
                    .single();

                if (existingPayment?.status === 'approved') {
                    console.log(`Payment ${paymentId} already processed (Status: Approved). Ensuring Profile is Up-to-Date.`);
                    // We DO NOT return here. We allow the profile update to run again to "heal" any inconsistencies.
                }

                // 2. Upsert Payment Record into History
                const { error: paymentError } = await supabase
                    .from('payment_history')
                    .upsert({
                        payment_id: paymentId.toString(),
                        user_id: userId,
                        amount: paymentData.transaction_amount,
                        status: paymentStatus,
                        payment_method: paymentData.payment_method_id,
                        processed_at: new Date().toISOString(),
                        metadata: paymentData
                    }, { onConflict: 'payment_id' });

                if (paymentError) {
                    console.error("Error logging payment history:", paymentError);
                }

                // 3. Update PRO Profile
                if (paymentStatus === 'approved') {
                    // Mensal = 1 mês, anual = 1 ano (antes, qualquer pagamento dava 1 ano).
                    // PRO Entregas: também grava rotas_until (até quando vale o gestor de rotas).
                    const paidPlan = getPaidPlan(paymentData);
                    const approvedUpdate = getApprovedProfileUpdate(paymentData, previousProfile);
                    const premiumUntil = new Date(approvedUpdate.premium_until);

                    const { data: updatedProfile, error: updateError } = await supabase
                        .from('profiles')
                        .update({
                            is_premium: true,
                            plano: 'pro',
                            status_assinatura: 'ativa',
                            premium_until: premiumUntil.toISOString(),
                            ...(approvedUpdate.rotas_until ? { rotas_until: approvedUpdate.rotas_until } : {}),
                            last_payment_id: paymentId.toString()
                        })
                        .eq('id', userId)
                        .select();

                    if (updateError) {
                        console.error("Database Update Error:", updateError);
                    } else if (!updatedProfile || updatedProfile.length === 0) {
                        // Profile missing? Create one!
                        console.log("Profile missing for user. Creating new PRO profile...");
                        const { error: insertError } = await supabase.from('profiles').insert({
                            id: userId,
                            email: paymentData.payer?.email || '',
                            is_premium: true,
                            plano: 'pro',
                            status_assinatura: 'ativa',
                            premium_until: premiumUntil.toISOString(),
                            ...(approvedUpdate.rotas_until ? { rotas_until: approvedUpdate.rotas_until } : {}),
                            last_payment_id: paymentId.toString(),
                            created_at: new Date().toISOString()
                        });

                        if (insertError) console.error("Error creating missing profile:", insertError);
                        else console.log(`SUCCESS: Created and Upgraded User ${userId} to PRO (${paidPlan}).`);
                    } else {
                        console.log(`SUCCESS: User ${userId} upgraded to PRO (${paidPlan}) until ${premiumUntil.toISOString()} (Payment ${paymentId}).`);
                    }

                    // 3b. Push notification — melhor esforço, não deve travar o webhook se falhar.
                    try {
                        await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`, {
                            method: 'POST',
                            headers: {
                                Authorization: `Bearer ${dedicatedKey}`,
                                'Content-Type': 'application/json',
                            },
                            body: JSON.stringify({
                                user_id: userId,
                                title: 'Pagamento confirmado!',
                                body: paidTier === 'pro'
                                    ? 'Sua assinatura PRO foi ativada. Aproveite todos os recursos.'
                                    : 'Seu PRO Entregas foi ativado. A "Minha rota de hoje" já pode ordenar suas paradas.',
                            }),
                        });
                    } catch (pushError) {
                        console.error('Push notification error:', pushError);
                    }

                    // 4. Referral Commission Processing
                    try {
                        // Fetch Refferer ID
                        const { data: payerProfile } = await supabase
                            .from('profiles')
                            .select('referrer_id')
                            .eq('id', userId)
                            .single();

                        if (payerProfile?.referrer_id) {
                            // Requirement: Primeira conversão apenas. 
                            // Check if this user (referred) already generated a commission before.
                            const { data: previousComm } = await supabase
                                .from('referral_commissions')
                                .select('id')
                                .eq('referred_id', userId)
                                .limit(1);

                            if (previousComm && previousComm.length > 0) {
                                console.log(`Referral commission skipped: User ${userId} already has a previous commission.`);
                            } else {
                                // Calculate 20%
                                const commissionPercentage = 20;
                                const commissionAmount = Number(paymentData.transaction_amount) * (commissionPercentage / 100);

                                // Idempotent Insert (by transaction_id/paymentId)
                                const { error: commError } = await supabase.from('referral_commissions').insert({
                                    referrer_id: payerProfile.referrer_id,
                                    referred_id: userId,
                                    amount: commissionAmount,
                                    base_amount: paymentData.transaction_amount,
                                    commission_percentage: commissionPercentage,
                                    transaction_id: paymentId.toString(),
                                    status: 'pending'
                                });

                                if (commError) {
                                    if (!commError.message.includes('unique constraint')) {
                                        console.error("Error creating commission:", commError);
                                    }
                                } else {
                                    console.log(`Referral commission recorded (20%) for referrer ${payerProfile.referrer_id} from referred ${userId}`);
                                }
                            }
                        }
                    } catch (refError) {
                        console.error("Error processing referral logic:", refError);
                    }
                }
            } catch (mpError) {
                console.error("Mercado Pago Lookup Error:", mpError);
            }
        }

        return new Response(JSON.stringify({ received: true }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 200,
        });

    } catch (error) {
        console.error("Webhook Error:", error);
        return new Response(
            JSON.stringify({ error: error.message }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 },
        );
    }
});
