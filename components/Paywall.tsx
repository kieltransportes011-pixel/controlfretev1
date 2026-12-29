import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { User } from '../types';
import { Card } from './Card';
import { Shield, Crown, ExternalLink, Ticket } from 'lucide-react';
import { CouponRedeem } from './CouponRedeem';
import { supabase } from '../supabase';
import { PricingCard } from './PricingCard';
import { useToast } from '../contexts/ToastContext';
import { getPlanPrices } from '../utils/blackFriday';
import { CHECKOUT_STARTED_KEY } from '../utils/checkoutRecovery';
import { ROUTES_ANNUAL_PRICE, ROUTES_MONTHLY_PRICE, formatBRL, hasRoutesPlan, routesFeatureEnabled, upgradePrice } from '../utils/routesPlan';

interface PaywallProps {
  user: User;
  onPaymentSuccess: () => void;
  onCancel?: () => void;
  // Cupom de 30 dias PRO usado: recarregar o perfil.
  onCouponRedeemed?: () => void;
}

// Google Play policy requires digital subscriptions purchased from inside an
// Android app to go through Google Play Billing. We don't integrate that, so
// on native Android the in-app checkout is replaced with a link to the
// website instead — the app itself never initiates a purchase.
// Assinatura mensal automática: desligada até o Kiel aprovar e o teste no Mercado Pago passar.
// Para ligar, definir VITE_PRO_SUBSCRIPTION=on no ambiente da Vercel.
const SUBSCRIPTION_ENABLED = import.meta.env.VITE_PRO_SUBSCRIPTION === 'on';

const IS_NATIVE_ANDROID = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

// Script do Mercado Pago: antes era baixado na abertura do site, para todo mundo.
// Agora só é baixado quando a tela de planos abre (uma vez só).
const MP_SDK_URL = 'https://sdk.mercadopago.com/js/v2';
const loadMercadoPagoSdk = () => {
  if (typeof document === 'undefined' || document.querySelector(`script[src="${MP_SDK_URL}"]`)) return;
  const script = document.createElement('script');
  script.src = MP_SDK_URL;
  script.async = true;
  document.head.appendChild(script);
};

export const Paywall: React.FC<PaywallProps> = ({ user, onCancel, onCouponRedeemed }) => {
  const { error: toastError } = useToast();
  const [loading, setLoading] = useState(false);
  const [showCoupon, setShowCoupon] = useState(false);

  useEffect(() => { if (!IS_NATIVE_ANDROID) loadMercadoPagoSdk(); }, []);

  const prices = getPlanPrices();

  // PRO Entregas (gestor de rotas). Escondido até o lançamento (VITE_ROTAS=on); admin já vê.
  const showRoutes = routesFeatureEnabled(user.role);
  const alreadyRoutes = hasRoutesPlan(user);
  const isPaidPro = !!user.isPremium && (!user.premiumUntil || new Date(user.premiumUntil).getTime() > Date.now());
  const upgrade = isPaidPro && !alreadyRoutes ? upgradePrice(user.premiumUntil) : null;

  const handleCheckout = async (planType: string = 'annual_promo') => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body: { email: user.email, plan: planType }
      });

      if (error) throw error;
      if (!data?.init_point) throw new Error("Link de pagamento não retornado.");

      // Guarda que o pagamento foi iniciado (para o aviso "Seu PRO está quase lá" se a pessoa voltar sem pagar).
      try { localStorage.setItem(CHECKOUT_STARTED_KEY, JSON.stringify({ at: Date.now(), plan: planType })); } catch { /* sem armazenamento */ }

      // Redirect to Mercado Pago Official Checkout
      window.location.href = data.init_point;

    } catch (err: any) {
      console.error('Erro ao iniciar checkout:', err);
      toastError(`Erro: ${err.message || 'Falha ao conectar com Mercado Pago'}`);
      setLoading(false);
    }
  };

  const handleSubscription = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-subscription', { body: {} });
      if (error) throw error;
      if (!data?.init_point) throw new Error('Link da assinatura não retornado.');
      window.location.href = data.init_point;
    } catch (err: any) {
      toastError(`Erro: ${err.message || 'Falha ao conectar com Mercado Pago'}`);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/95 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn overflow-y-auto">
      <Card className="max-w-6xl w-full bg-slate-50 dark:bg-slate-950 border-none relative overflow-visible shadow-2xl p-0">
        {onCancel && (
          <button
            onClick={onCancel}
            className="absolute -top-2 -right-2 z-50 bg-slate-800 text-white p-2 rounded-full hover:bg-slate-700 shadow-lg border-2 border-slate-600"
          >
            ✕
          </button>
        )}

        <div className="p-6 md:p-8 text-center bg-white dark:bg-slate-900 rounded-t-2xl border-b border-slate-100 dark:border-slate-800">
          <div className="w-16 h-16 bg-brand/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <Crown className="w-8 h-8 text-brand" />
          </div>
          <h1 className="text-2xl font-black text-slate-800 dark:text-white uppercase tracking-tight mb-2">
            Escolha seu Plano
          </h1>
          <p className="text-slate-500 font-medium max-w-lg mx-auto">
            Desbloqueie todo o potencial do Control Frete. <strong>Oferta por tempo limitado.</strong>
          </p>
        </div>

        {IS_NATIVE_ANDROID ? (
          <div className="p-8 md:p-12 text-center">
            <p className="text-slate-600 dark:text-slate-300 max-w-md mx-auto mb-6 leading-relaxed">
              Para assinar ou gerenciar seu plano PRO, acesse o Control Frete pelo navegador do seu celular ou computador. Sua conta e seus dados continuam os mesmos.
            </p>
            <a
              href="https://www.controlfrete.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-brand hover:bg-brand-hover text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wide text-sm transition-colors"
            >
              Acessar controlfrete.com.br <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        ) : (
        <div className="p-4 md:p-8">
          <div className="grid md:grid-cols-2 gap-6 items-center max-w-2xl mx-auto">
            {/* Mensal */}
            <PricingCard
              title="Mensal"
              price={prices.monthly}
              oldPrice={prices.monthlyOld}
              period="mês"
              description="Flexibilidade total para testar."
              features={[
                "Fretes ILIMITADOS",
                "Histórico Completo",
                "Recibos Profissionais",
                "Sem fidelidade"
              ]}
              onSelect={() => handleCheckout('monthly')}
            />

            {/* Anual */}
            <PricingCard
              title="Anual Pro"
              price={prices.annual}
              oldPrice={prices.annualOld}
              period="ano"
              description={`Melhor custo-benefício. Apenas ${prices.annualPerMonth}/mês.`}
              features={[
                "Tudo do Plano Mensal",
                "Prioridade no Suporte",
                "Bônus Exclusivos",
                "Economia de mais de 50%"
              ]}
              highlight={true}
              tag={prices.blackFriday ? 'BLACK FRIDAY -50%' : 'MAIS POPULAR'}
              onSelect={() => handleCheckout('annual_promo')}
            />
          </div>

          {showRoutes && (
            <div data-testid="planos-entregas" className="max-w-2xl mx-auto mt-8">
              <div className="text-center mb-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-brand">Novo</p>
                <h2 className="text-xl font-black text-slate-800 dark:text-white">PRO Entregas</h2>
                <p className="text-sm text-slate-500">Para quem faz entregas porta a porta: tudo do PRO e mais a "Minha rota de hoje" com até 75 paradas e ordenação automática.</p>
              </div>
              {alreadyRoutes ? (
                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800 text-center text-sm font-bold text-emerald-700 dark:text-emerald-300" data-testid="ja-tem-entregas">
                  Você já tem o PRO Entregas{user.rotasUntil ? ` até ${new Date(user.rotasUntil).toLocaleDateString('pt-BR')}` : ''}.
                </div>
              ) : upgrade ? (
                <div className="p-5 rounded-2xl border-2 border-brand bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4" data-testid="upgrade-entregas">
                  <div>
                    <p className="text-sm font-black text-slate-800 dark:text-white">Você já é PRO: faça o upgrade</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Paga só a diferença pelos {upgrade.months} {upgrade.months === 1 ? 'mês' : 'meses'} que faltam do seu PRO
                      {user.premiumUntil ? ` (até ${new Date(user.premiumUntil).toLocaleDateString('pt-BR')})` : ''}.
                    </p>
                  </div>
                  <button disabled={loading} onClick={() => handleCheckout('entregas_upgrade')} className="shrink-0 px-5 py-3 rounded-xl bg-brand text-white text-xs font-black uppercase tracking-widest disabled:opacity-60">
                    Fazer upgrade · {formatBRL(upgrade.price)}
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-6 items-center">
                  <PricingCard
                    title="Entregas Mensal"
                    price={formatBRL(ROUTES_MONTHLY_PRICE)}
                    period="mês"
                    description="PRO completo + gestor de rotas."
                    features={[
                      "Tudo do PRO",
                      "Até 75 paradas por rota",
                      "Ordena a rota sozinho",
                      "Fecha o dia como frete"
                    ]}
                    onSelect={() => handleCheckout('entregas_monthly')}
                  />
                  <PricingCard
                    title="Entregas Anual"
                    price={formatBRL(ROUTES_ANNUAL_PRICE)}
                    period="ano"
                    description={`Sai por ${formatBRL(ROUTES_ANNUAL_PRICE / 12)}/mês.`}
                    features={[
                      "Tudo do Entregas Mensal",
                      "Economize R$ 38,90 no ano",
                      "Prioridade no Suporte"
                    ]}
                    highlight={true}
                    tag="PARA ENTREGADORES"
                    onSelect={() => handleCheckout('entregas_annual')}
                  />
                </div>
              )}
            </div>
          )}

          {SUBSCRIPTION_ENABLED && (
            <div data-testid="assinatura-automatica" className="max-w-2xl mx-auto mt-6 p-4 rounded-2xl border border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-black text-slate-800 dark:text-white">Mensal automático no cartão: R$ 9,90/mês</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">Renova sozinho todo mês, sem precisar lembrar de pagar. Cancele quando quiser no Mercado Pago.</p>
              </div>
              <button disabled={loading} onClick={handleSubscription} className="shrink-0 px-4 py-2.5 rounded-xl bg-brand-secondary text-white text-xs font-black uppercase tracking-widest disabled:opacity-60">
                Assinar no cartão
              </button>
            </div>
          )}

          <div className="mt-8 flex flex-col items-center">
            <p className="text-xs text-slate-400 mb-2 font-medium">Aceitamos:</p>
            <div className="flex gap-3 grayscale opacity-60 hover:grayscale-0 hover:opacity-100 transition-all">
              <span className="bg-white border text-brand font-bold px-2 py-1 rounded text-xs select-none shadow-sm">PIX</span>
              <span className="bg-white border text-blue-800 font-bold px-2 py-1 rounded text-xs select-none shadow-sm">Cartão de Crédito</span>
              <span className="bg-white border text-slate-600 font-bold px-2 py-1 rounded text-xs select-none shadow-sm">Boleto</span>
            </div>
          </div>
        </div>
        )}

        {(!isPaidPro || showCoupon) && (
          <div className="px-4 pb-6 md:px-8 -mt-2 max-w-sm mx-auto w-full" data-testid="paywall-cupom">
            {showCoupon ? (
              <CouponRedeem compact onRedeemed={() => onCouponRedeemed?.()} onDone={onCancel} />
            ) : (
              <button onClick={() => setShowCoupon(true)} className="w-full flex items-center justify-center gap-1.5 text-sm font-extrabold text-slate-500 dark:text-slate-400 hover:text-brand" data-testid="tem-cupom">
                <Ticket className="w-4 h-4" /> Tem um cupom? Toque aqui
              </button>
            )}
          </div>
        )}

        {!IS_NATIVE_ANDROID && (
        <div className="p-4 text-center bg-slate-100 dark:bg-slate-900 rounded-b-2xl border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-center gap-2 text-[10px] text-slate-400 font-bold uppercase">
            <Shield className="w-3 h-3" />
            Pagamento 100% Seguro via Mercado Pago
          </div>
        </div>
        )}
      </Card>
    </div>
  );
};
