// Preços e duração dos planos PRO. É daqui que sai o valor cobrado no Mercado Pago.
//
// Black Friday 2026: metade do preço até 30/11 às 23:59 (horário de Brasília).
// Em 01/12/2026 00:00 volta sozinho ao preço normal. A mesma data está em
// utils/blackFriday.ts (o que aparece nas telas). Se mudar aqui, mude lá também.
export const BLACK_FRIDAY_END = new Date('2026-12-01T00:00:00-03:00').getTime();

export const isBlackFridayActive = (now: number = Date.now()) => now < BLACK_FRIDAY_END;

export type PlanType = 'monthly' | 'annual' | 'annual_promo' | 'entregas_monthly' | 'entregas_annual' | 'entregas_upgrade';

// ---------- PRO Entregas (PRO + gestor de rotas) ----------
// Preços aprovados pelo Kiel em 03/12/2026. As mesmas contas estão em utils/routesPlan.ts (telas).
// Sem desconto de Black Friday: em promoções, no máximo 25% (cada ordenação de rota custa no Google).
export const ROUTES_MONTHLY_PRICE = 19.90;
export const ROUTES_ANNUAL_PRICE = 199.90;
export const UPGRADE_PER_MONTH = 12.50;
export const UPGRADE_MIN = 10.00;
export const UPGRADE_MAX_MONTHS = 12;

export const isRoutesPlan = (planType: string) => planType === 'entregas_monthly' || planType === 'entregas_annual';

// Meses de PRO que ainda faltam (arredondado; PRO sem data = 12 meses; vencido = 0).
export const remainingProMonths = (premiumUntil: string | null | undefined, now: number = Date.now()) => {
    if (!premiumUntil) return UPGRADE_MAX_MONTHS;
    const until = new Date(premiumUntil).getTime();
    if (!Number.isFinite(until) || until <= now) return 0;
    const days = (until - now) / 86400000;
    return Math.min(UPGRADE_MAX_MONTHS, Math.max(1, Math.round(days / 30.4)));
};

// Upgrade de quem já é PRO: paga a diferença pelos meses que faltam.
// O gestor vale até o fim do PRO atual (premium_until). PRO sem data: 1 ano a partir de hoje.
export const getUpgradeItem = (premiumUntil: string | null | undefined, now: number = Date.now()) => {
    const months = remainingProMonths(premiumUntil, now);
    if (months <= 0) return null;
    const price = months <= 1 ? UPGRADE_MIN : Math.round(months * UPGRADE_PER_MONTH * 100) / 100;
    const until = premiumUntil ? new Date(premiumUntil) : new Date(new Date(now).setFullYear(new Date(now).getFullYear() + 1));
    return {
        item: {
            id: 'entregas_upgrade',
            title: 'Upgrade para Control Frete PRO Entregas',
            description: `Gestor de rotas até o fim do seu PRO (${months} ${months === 1 ? 'mês' : 'meses'})`,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: price,
        },
        months,
        until,
    };
};

export const getCheckoutItem = (planType: string, now: number = Date.now()) => {
    if (planType === 'entregas_monthly') {
        return {
            id: 'entregas_monthly',
            title: 'Assinatura Mensal Control Frete PRO Entregas',
            description: 'PRO + gestor de rotas - 1 Mês',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: ROUTES_MONTHLY_PRICE,
        };
    }
    if (planType === 'entregas_annual') {
        return {
            id: 'entregas_annual',
            title: 'Assinatura Anual Control Frete PRO Entregas',
            description: 'PRO + gestor de rotas - 1 Ano',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: ROUTES_ANNUAL_PRICE,
        };
    }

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
    if (fromMetadata === 'monthly' || itemId === 'pro_monthly' || itemId === 'entregas_monthly') return 'monthly';
    return 'annual';
};

// Qual produto foi pago: PRO, PRO Entregas, ou o upgrade do PRO para o PRO Entregas.
export const getPaidTier = (paymentData: any): 'pro' | 'entregas' | 'entregas_upgrade' => {
    const tier = paymentData?.metadata?.tier;
    const itemId = paymentData?.additional_info?.items?.[0]?.id;
    if (tier === 'entregas_upgrade' || itemId === 'entregas_upgrade') return 'entregas_upgrade';
    if (tier === 'entregas' || itemId === 'entregas_monthly' || itemId === 'entregas_annual') return 'entregas';
    return 'pro';
};

// Upgrade: até quando vale (gravado no pagamento na hora da compra).
const upgradeUntil = (paymentData: any): Date | null => {
    const raw = paymentData?.metadata?.upgrade_until;
    const d = raw ? new Date(raw) : null;
    return d && Number.isFinite(d.getTime()) ? d : null;
};

// O que gravar no perfil quando o pagamento é aprovado.
// previous = como o perfil estava ANTES deste pagamento (o gatilho do banco
// handle_payment_approved muda premium_until para +1 ano assim que o pagamento
// entra no histórico; por isso o webhook lê o perfil antes e corrige aqui).
export const getApprovedProfileUpdate = (
    paymentData: any,
    previous: { premium_until?: string | null; rotas_until?: string | null } | null,
) => {
    const tier = getPaidTier(paymentData);
    const prevPremium = previous?.premium_until ? new Date(previous.premium_until) : null;
    const prevValid = prevPremium && Number.isFinite(prevPremium.getTime()) ? prevPremium : null;

    if (tier === 'entregas_upgrade') {
        const until = upgradeUntil(paymentData) ?? getPremiumUntil(paymentData);
        // O PRO continua até onde já ia (ou até a data do upgrade, se for maior).
        const premium = prevValid && prevValid > until ? prevValid : until;
        return { tier, premium_until: premium.toISOString(), rotas_until: until.toISOString() };
    }

    const until = getPremiumUntil(paymentData);
    if (tier === 'entregas') {
        // Não encurta um PRO que já ia mais longe.
        const premium = prevValid && prevValid > until ? prevValid : until;
        return { tier, premium_until: premium.toISOString(), rotas_until: until.toISOString() };
    }
    return { tier, premium_until: until.toISOString() } as { tier: typeof tier; premium_until: string; rotas_until?: string };
};

// Até quando o PRO vale: 1 mês para o mensal, 1 ano para o anual,
// contando da data de aprovação do pagamento (assim, reprocessar o mesmo
// pagamento não estica o prazo).
export const getPremiumUntil = (paymentData: any): Date => {
    if (getPaidTier(paymentData) === 'entregas_upgrade') {
        const u = upgradeUntil(paymentData);
        if (u) return u;
    }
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
