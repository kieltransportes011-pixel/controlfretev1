import React, { useEffect, useState } from 'react';
import { Clock, X, ArrowRight, Lock, Check } from 'lucide-react';
import { getPlanPrices } from '../utils/blackFriday';
import { isStoreApp } from '../utils/platform';
import { FREE_MONTHLY_FREIGHTS, FREE_HISTORY_DAYS } from '../utils/freePlan';
import { formatCurrency } from '../utils';
import { whatsNewAlreadySeen } from './WhatsNewModal';

// Janela "Seu teste PRO acabou". Aparece uma vez por aparelho, para quem
// terminou o teste há no máximo 30 dias e não assinou. Mostra o que a pessoa
// fez no teste e o que muda no plano gratuito.
const STORAGE_KEY = 'control_frete_fim_teste_visto';
const nb = (t: string) => t.replace(' ', '\u00A0'); // não quebra "R$ 4,95" no meio
const SHOW_UP_TO_DAYS_AFTER = 30;

interface TrialEndedModalProps {
    trialEndDate: Date | null; // null para quem é PRO
    freightCount: number;
    freightTotal: number;
    onUpgrade: () => void;
    onAddFreight: () => void;
}

export const TrialEndedModal: React.FC<TrialEndedModalProps> = ({ trialEndDate, freightCount, freightTotal, onUpgrade, onAddFreight }) => {
    const [open, setOpen] = useState(false);
    const key = trialEndDate ? trialEndDate.toISOString().slice(0, 10) : '';

    useEffect(() => {
        if (!trialEndDate) return;
        const daysSinceEnd = (Date.now() - trialEndDate.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceEnd < 0 || daysSinceEnd > SHOW_UP_TO_DAYS_AFTER) return;
        // Não aparece por cima da janela de Novidades.
        if (!whatsNewAlreadySeen()) return;
        try {
            if (localStorage.getItem(STORAGE_KEY) === key) return;
        } catch {
            return;
        }
        setOpen(true);
    }, [key]);

    if (!open) return null;

    const close = () => {
        setOpen(false);
        try {
            localStorage.setItem(STORAGE_KEY, key);
        } catch {
            // Sem armazenamento: só fecha.
        }
    };

    const prices = getPlanPrices();
    const usedTrial = freightCount > 0;

    return (
        <div
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trial-ended-title"
        >
            <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 to-orange-500 shrink-0" />

                <div className="relative px-6 pt-6 pb-2 overflow-y-auto">
                    <button
                        onClick={close}
                        aria-label="Fechar"
                        className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/10 flex items-center justify-center mb-4">
                        <Clock className="w-6 h-6 text-amber-500" />
                    </div>
                    <h2 id="trial-ended-title" className="text-2xl font-black text-slate-900 dark:text-white tracking-tight pr-8">
                        Seu teste PRO acabou
                    </h2>

                    {usedTrial ? (
                        <div className="mt-4 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800 p-4">
                            <p className="text-sm text-slate-700 dark:text-slate-200">
                                No teste você lançou <strong>{freightCount} {freightCount === 1 ? 'frete' : 'fretes'}</strong>, somando{' '}
                                <strong className="text-emerald-700 dark:text-emerald-400 whitespace-nowrap">{formatCurrency(freightTotal)}</strong>.
                            </p>
                        </div>
                    ) : (
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Você não chegou a lançar fretes no teste. No plano gratuito você ainda pode lançar até {FREE_MONTHLY_FREIGHTS} por mês e ver quanto sobra de cada um.
                        </p>
                    )}

                    <p className="mt-5 text-[11px] font-black text-slate-400 uppercase tracking-widest">No plano gratuito</p>
                    <ul className="mt-2 space-y-2">
                        {[
                            `Até ${FREE_MONTHLY_FREIGHTS} fretes por mês`,
                            `Histórico só dos últimos ${FREE_HISTORY_DAYS} dias`,
                            'Frota, Agenda, Metas e recibo em PDF bloqueados',
                        ].map((t) => (
                            <li key={t} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                                <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" /> {t}
                            </li>
                        ))}
                    </ul>

                    <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" /> No PRO tudo continua liberado, sem limite.
                    </p>
                </div>

                <div className="p-6 pt-4 space-y-2 shrink-0 border-t border-slate-100 dark:border-slate-800">
                    <button
                        onClick={() => { close(); onUpgrade(); }}
                        className="w-full py-3.5 font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-2xl shadow-lg shadow-amber-500/20 active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                        {isStoreApp ? 'Conhecer o PRO' : prices.blackFriday ? `Continuar no PRO com 50% off` : `Continuar no PRO`} <ArrowRight className="w-4 h-4" />
                    </button>
                    <p hidden={isStoreApp} className="text-center text-xs text-slate-500 dark:text-slate-400">
                        Anual por {nb(prices.annual)} (sai {nb(prices.annualPerMonth)} por mês) ou mensal por {nb(prices.monthly)}
                    </p>
                    <button
                        onClick={() => { close(); if (!usedTrial) onAddFreight(); }}
                        className="w-full py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-2xl"
                    >
                        {usedTrial ? 'Seguir no gratuito' : 'Lançar um frete no gratuito'}
                    </button>
                </div>
            </div>
        </div>
    );
};
