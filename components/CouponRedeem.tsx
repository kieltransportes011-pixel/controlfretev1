import React, { useState } from 'react';
import { Crown, Loader2, Ticket } from 'lucide-react';
import { supabase } from '../supabase';
import { couponErrorMessage, formatDateBR, normalizeCouponCode } from '../utils/proCoupons';

export interface RedeemResult { ok: boolean; error?: string; premium_until?: string; expires_at?: string; days?: number }

// Troca o cupom por PRO no servidor. Nunca lança erro: devolve { ok:false, error }.
export const redeemProCoupon = async (code: string): Promise<RedeemResult> => {
    const { data, error } = await supabase.rpc('redeem_pro_coupon', { p_code: normalizeCouponCode(code) });
    if (error || !data) return { ok: false, error: 'network' };
    return data as RedeemResult;
};

interface Props {
    initialCode?: string;
    // Chamado depois que o PRO foi liberado (para recarregar o perfil).
    onRedeemed?: (premiumUntil: string) => void;
    onDone?: () => void;
    compact?: boolean;
}

export const CouponRedeem: React.FC<Props> = ({ initialCode = '', onRedeemed, onDone, compact }) => {
    const [code, setCode] = useState(normalizeCouponCode(initialCode));
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [until, setUntil] = useState<string | null>(null);

    const submit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (code.length < 3) { setError('Digite o código do cupom.'); return; }
        setLoading(true);
        setError(null);
        const res = await redeemProCoupon(code);
        setLoading(false);
        if (res.ok && res.premium_until) {
            setUntil(res.premium_until);
            onRedeemed?.(res.premium_until);
        } else {
            setError(couponErrorMessage(res.error || '', res.expires_at));
        }
    };

    if (until) {
        return (
            <div className="bg-gradient-to-br from-slate-900 to-blue-900 text-white rounded-3xl p-6 text-center shadow-lg" data-testid="cupom-sucesso">
                <div className="w-14 h-14 rounded-full bg-amber-400 text-amber-950 flex items-center justify-center mx-auto"><Crown className="w-7 h-7" /></div>
                <p className="text-xl font-black mt-3">PRO ativado!</p>
                <p className="text-sm text-slate-300 mt-1">Você tem o PRO até <b className="text-amber-300">{formatDateBR(until)}</b>. Aproveite tudo sem limite.</p>
                {onDone && <button onClick={onDone} className="mt-5 w-full py-3 rounded-xl bg-amber-400 text-amber-950 font-black">Começar</button>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-3" data-testid="form-usar-cupom">
            {!compact && (
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                    Recebeu um código no grupo? Digite abaixo e ganhe <b className="text-slate-800 dark:text-white">30 dias do PRO</b>, sem pagar nada.
                </p>
            )}
            <input
                value={code}
                onChange={e => { setCode(normalizeCouponCode(e.target.value)); setError(null); }}
                placeholder="CÓDIGO"
                maxLength={30}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Código do cupom"
                data-testid="campo-cupom"
                className={`w-full text-center font-mono font-black tracking-[0.2em] uppercase rounded-2xl border-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:border-brand placeholder:text-slate-300 dark:placeholder:text-slate-600 ${compact ? 'text-lg py-3' : 'text-2xl py-4'} ${error ? 'border-red-300 dark:border-red-800' : 'border-slate-200 dark:border-slate-700'}`}
            />
            {error && <p className="text-sm font-bold text-red-600 dark:text-red-400" data-testid="cupom-erro">{error}</p>}
            <button type="submit" disabled={loading} className="w-full py-3.5 rounded-xl bg-amber-400 text-amber-950 font-black flex items-center justify-center gap-2 disabled:opacity-60" data-testid="ativar-cupom">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Ticket className="w-4 h-4" /> Ativar meus 30 dias</>}
            </button>
            {!compact && (
                <ul className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-4 text-[13px] font-semibold text-slate-600 dark:text-slate-300 space-y-1.5">
                    <li>✓ Fretes sem limite, recibo, fechamento do mês e tudo do PRO</li>
                    <li>✓ Não precisa de cartão</li>
                    <li>✓ No fim dos 30 dias volta para o grátis sozinho (avisamos 3 dias antes)</li>
                    <li>✓ Vale um cupom por conta</li>
                </ul>
            )}
        </form>
    );
};

export default CouponRedeem;
