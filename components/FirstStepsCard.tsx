import React, { useState } from 'react';
import { Check, Truck, Fuel, TrendingUp, X, ArrowRight } from 'lucide-react';

// Cartão "Comece por aqui" no painel, para quem ainda não lançou frete ou gasto.
// Some sozinho quando a pessoa lança os dois, ou quando ela fecha (fica salvo no aparelho).
const STORAGE_KEY = 'control_frete_primeiros_passos_fechado';

const wasDismissed = () => {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
};

interface FirstStepsCardProps {
    hasFreight: boolean;
    hasExpense: boolean;
    trialDaysRemaining: number; // 0 quando não está no teste
    onAddFreight: () => void;
    onAddExpense: () => void;
}

export const FirstStepsCard: React.FC<FirstStepsCardProps> = ({ hasFreight, hasExpense, trialDaysRemaining, onAddFreight, onAddExpense }) => {
    const [dismissed, setDismissed] = useState(wasDismissed);

    if (dismissed || (hasFreight && hasExpense)) return null;

    const dismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(STORAGE_KEY, '1');
        } catch {
            // Sem armazenamento (ex: aba anônima): só esconde agora.
        }
    };

    const steps = [
        {
            done: hasFreight,
            icon: Truck,
            title: 'Lance seu primeiro frete',
            text: 'Cliente, data e valor. Leva menos de 1 minuto.',
            action: 'Lançar frete',
            onClick: onAddFreight,
        },
        {
            done: hasExpense,
            icon: Fuel,
            title: 'Lance um gasto',
            text: 'Diesel, pedágio, manutenção, o que você pagou.',
            action: 'Lançar gasto',
            onClick: onAddExpense,
        },
        {
            done: hasFreight && hasExpense,
            icon: TrendingUp,
            title: 'Veja quanto sobrou de verdade',
            text: 'O painel mostra seu lucro real, já descontando os gastos.',
        },
    ];
    const doneCount = steps.filter((s) => s.done).length;
    const next = steps.find((s) => !s.done && s.onClick);

    return (
        <div className="relative bg-white dark:bg-slate-900 border-2 border-brand/30 rounded-2xl p-5 shadow-lg shadow-brand/5">
            <button
                onClick={dismiss}
                aria-label="Fechar"
                className="absolute right-3 top-3 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
                <X className="w-4 h-4" />
            </button>

            <p className="text-[10px] font-black text-brand uppercase tracking-widest">Comece por aqui · {doneCount} de 3</p>
            <h2 className="text-lg font-black text-slate-800 dark:text-white tracking-tight mt-1 pr-8">
                Descubra quanto você lucra em cada frete
            </h2>
            {trialDaysRemaining > 3 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                    Você tem {trialDaysRemaining} {trialDaysRemaining === 1 ? 'dia' : 'dias'} de PRO liberado para testar tudo.
                </p>
            )}

            <ol className="mt-4 space-y-3">
                {steps.map((s, i) => (
                    <li key={s.title} className="flex items-start gap-3">
                        <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${s.done
                                ? 'bg-emerald-500 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}
                        >
                            {s.done ? <Check className="w-4 h-4" /> : <span className="text-xs font-black">{i + 1}</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className={`text-sm font-bold ${s.done ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-white'}`}>{s.title}</p>
                            {!s.done && <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">{s.text}</p>}
                        </div>
                    </li>
                ))}
            </ol>

            {next && (
                <button
                    onClick={next.onClick}
                    className="mt-4 w-full py-3 bg-brand text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-lg shadow-brand/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                >
                    {next.action} <ArrowRight className="w-4 h-4" />
                </button>
            )}
        </div>
    );
};
