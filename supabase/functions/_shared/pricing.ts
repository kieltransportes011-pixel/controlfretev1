// Preços e duração dos planos PRO. É daqui que sai o valor cobrado no Mercado Pago.
//
// Black Friday 2026: metade do preço até 30/11 às 23:59 (horário de Brasília).
// Em 01/12/2026 00:00 volta sozinho ao preço normal. A mesma data está em
// utils/blackFriday.ts (o que aparece nas telas). Se mudar aqui, mude lá também.
export const BLACK_FRIDAY_END = new Date('2026-12-01T00:00:00-03:00').getTime();

export const isBlackFridayActive = (now: number = Date.now()) => now < BLACK_FRIDAY_END;

export type PlanType = 'monthly' | 'annual' | 'annual_promo';

export const getCheckoutItem = (planType: string, now: number = Date.now()) => {
    const bf = isBlackFridayActive(now);
    const suffix = bf ? ' (Black Friday)' : '';

    if (planType === 'monthly') {
        return {
            id: 'pro_monthly',
            title: `Assinatura Mensal Control Frete Pro${suffix}`,
            description: 'Acesso completo - 1 Mês',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: bf ? 4.95 : 9.90,
        };
    }

    // 'annual' e 'annual_promo' (padrão) são o mesmo plano anual.
    return {
        id: planType === 'annual' ? 'pro_annual' : 'pro_annual_promo',
        title: `Assinatura Anual Control Frete Pro${suffix}`,
        description: 'Acesso completo - 1 Ano',
        quantity: 1,
        currency_id: 'BRL',
        unit_price: bf ? 24.99 : 49.99,
    };
};

// Descobre qual plano foi pago, a partir dos dados do pagamento no Mercado Pago.
// Pagamentos antigos (sem essa informação) continuam valendo como anual.
export const getPaidPlan = (paymentData: any): 'monthly' | 'annual' => {
    // Cobrança da assinatura mensal automática (Mercado Pago "preapproval"): sempre mensal.
    if (paymentData?.operation_type === 'recurring_payment' || paymentData?.metadata?.preapproval_id) return 'monthly';
    const fromMetadata = paymentData?.metadata?.plan;
    const itemId = paymentData?.additional_info?.items?.[0]?.id;
    if (fromMetadata === 'monthly' || itemId === 'pro_monthly') return 'monthly';
    return 'annual';
};

// Até quando o PRO vale: 1 mês para o mensal, 1 ano para o anual,
// contando da data de aprovação do pagamento (assim, reprocessar o mesmo
// pagamento não estica o prazo).
export const getPremiumUntil = (paymentData: any): Date => {
    const approved = paymentData?.date_approved ? new Date(paymentData.date_approved) : new Date();
    const until = new Date(approved);
    if (getPaidPlan(paymentData) === 'monthly') {
        until.setMonth(until.getMonth() + 1);
    } else {
        until.setFullYear(until.getFullYear() + 1);
    }
    return until;
};

// Assinatura mensal com renovação automática no cartão (preparada, ainda não está no ar).
// Sem preço de Black Friday: a promoção vale só para a compra avulsa.
export const SUBSCRIPTION_MONTHLY_PRICE = 9.90;
export const getSubscriptionBody = (p: { userId: string; email: string; backUrl: string }) => ({
    reason: 'Control Frete PRO - assinatura mensal',
    external_reference: p.userId,
    payer_email: p.email,
    back_url: p.backUrl,
    auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: SUBSCRIPTION_MONTHLY_PRICE,
        currency_id: 'BRL',
    },
    status: 'pending',
});

// O que muda no perfil quando o Mercado Pago avisa que a assinatura mudou de situação.
// O PRO em si só é liberado pelo pagamento aprovado (fluxo de sempre); aqui só guardamos a situação.
// Cancelada ou pausada: o PRO continua até o premium_until que já foi pago, depois vence sozinho.
export const subscriptionProfileUpdate = (preapproval: { id: string; status: string }) => {
    const map: Record<string, string> = { authorized: 'ativa', pending: 'pendente', paused: 'pausada', cancelled: 'cancelada' };
    return { subscription_id: preapproval.id, subscription_status: map[preapproval.status] ?? preapproval.status };
};
