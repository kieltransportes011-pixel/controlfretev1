import React, { useEffect, useState } from 'react';
import { Sparkles, X, Route, FileText, Wrench, ArrowRight } from 'lucide-react';
import { isBlackFridayActive } from '../utils/blackFriday';

// Janela "Novidades" que aparece ao abrir o app.
// Cada pessoa vê uma vez por versão (fica salvo no próprio aparelho).
// Para anunciar novidades de novo: troque WHATS_NEW_VERSION e o conteúdo de SECTIONS.
export const WHATS_NEW_VERSION = '2027-01-02';
const STORAGE_KEY = 'control_frete_novidades_vistas';

interface Section {
    icon: React.ElementType;
    color: string;
    title: string;
    items: string[];
    onlyDuringBlackFriday?: boolean;
}

const SECTIONS: Section[] = [
    {
        icon: Route,
        color: 'text-brand-secondary bg-brand-secondary/10',
        title: 'Minha rota de hoje',
        items: [
            'Para quem faz entregas porta a porta: cole a lista de endereços e siga parada por parada',
            'Bipe o pacote com a câmera para carregar o carro, achar e entregar',
            'Avise "Estou chegando" pelo WhatsApp e guarde a foto do comprovante',
            'No fim do dia, a rota vira um frete no seu histórico',
            'No PRO Rotas são até 75 paradas, e o app coloca na melhor ordem',
        ],
    },
    {
        icon: FileText,
        color: 'text-purple-600 bg-purple-500/10 dark:text-purple-400',
        title: 'Digitalizar nota (PRO)',
        items: ['Tire a foto da nota: o app recorta, gera o PDF e você envia pelo WhatsApp ou e-mail. Fica no menu +'],
    },
    {
        icon: Wrench,
        color: 'text-amber-600 bg-amber-500/10 dark:text-amber-400',
        title: 'Manutenção já entra no Contas',
        items: ['Ao registrar uma manutenção da frota, a saída já é lançada no Contas, paga ou a pagar'],
    },
];

const alreadySeen = () => {
    try {
        return localStorage.getItem(STORAGE_KEY) === WHATS_NEW_VERSION;
    } catch {
        return false;
    }
};

// Usado por outras janelas para não abrirem por cima desta.
export const whatsNewAlreadySeen = alreadySeen;

interface WhatsNewModalProps {
    isPremium: boolean;
    onUpgrade: () => void;
}

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({ isPremium, onUpgrade }) => {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!alreadySeen()) setOpen(true);
    }, []);

    const close = () => {
        setOpen(false);
        try {
            localStorage.setItem(STORAGE_KEY, WHATS_NEW_VERSION);
        } catch {
            // Sem armazenamento (ex: aba anônima): só fecha.
        }
    };

    if (!open) return null;

    const blackFriday = isBlackFridayActive();
    const sections = SECTIONS.filter((s) => !s.onlyDuringBlackFriday || blackFriday);
    const showUpgrade = blackFriday && !isPremium;

    return (
        <div
            className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300"
            role="dialog"
            aria-modal="true"
            aria-labelledby="whats-new-title"
        >
            <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom-8 sm:zoom-in-95 duration-300">
                <div className="h-1.5 w-full bg-gradient-to-r from-brand-secondary via-blue-500 to-brand-primary shrink-0" />

                <div className="relative px-6 pt-6 pb-4 shrink-0">
                    <button
                        onClick={close}
                        aria-label="Fechar"
                        className="absolute right-4 top-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    <div className="w-12 h-12 rounded-2xl bg-brand-secondary/10 flex items-center justify-center mb-4">
                        <Sparkles className="w-6 h-6 text-brand-secondary" />
                    </div>
                    <p className="text-[11px] font-bold text-brand-secondary uppercase tracking-widest mb-1">
                        Atualização do app
                    </p>
                    <h2 id="whats-new-title" className="text-2xl font-black text-slate-900 dark:text-white tracking-tight pr-8">
                        Novidades no Control Frete
                    </h2>
                </div>

                <div className="px-6 overflow-y-auto space-y-5 pb-2">
                    {sections.map((s) => (
                        <section key={s.title}>
                            <div className="flex items-center gap-3 mb-2">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${s.color}`}>
                                    <s.icon className="w-4 h-4" />
                                </div>
                                <h3 className="font-bold text-slate-900 dark:text-white">{s.title}</h3>
                            </div>
                            <ul className="space-y-1.5 pl-11">
                                {s.items.map((item) => (
                                    <li key={item} className="text-sm text-slate-600 dark:text-slate-300 leading-snug relative before:content-[''] before:absolute before:-left-3 before:top-[0.45rem] before:w-1.5 before:h-1.5 before:rounded-full before:bg-slate-300 dark:before:bg-slate-600">
                                        {item}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>

                <div className="p-6 pt-4 space-y-2 shrink-0 border-t border-slate-100 dark:border-slate-800">
                    {showUpgrade && (
                        <button
                            onClick={() => {
                                close();
                                onUpgrade();
                            }}
                            className="w-full py-3.5 font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-2xl shadow-lg shadow-amber-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                        >
                            Quero o PRO com 50% off <ArrowRight className="w-4 h-4" />
                        </button>
                    )}
                    <button
                        onClick={close}
                        className={`w-full py-3.5 font-bold rounded-2xl transition-all active:scale-[0.98] ${showUpgrade
                            ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            : 'bg-brand-secondary hover:bg-brand-secondary/90 text-white shadow-lg shadow-brand-secondary/20'}`}
                    >
                        Entendi, vamos lá!
                    </button>
                </div>
            </div>
        </div>
    );
};
