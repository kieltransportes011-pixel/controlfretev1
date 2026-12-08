import React, { useState } from 'react';
import { X, ArrowRight, ArrowLeft, Plus, Truck, Fuel, Coins, Lock, FileText } from 'lucide-react';
import { brandLogo } from '../utils/christmasLogo';

// Tour "Conheça o Control Frete": telas curtas mostrando cada parte do app.
// Abre sozinho no primeiro acesso de contas novas (uma vez por aparelho) e
// pode ser aberto de novo em Ajustes > Suporte & Ajuda.
// No fim, quem ainda não lançou frete cai direto no cadastro do primeiro frete;
// dali em diante o cartão "Comece por aqui" do painel acompanha os passos.
export const TOUR_STORAGE_KEY = 'control_frete_tour_visto';
const NEW_ACCOUNT_DAYS = 14;

export const shouldAutoOpenTour = (createdAt: string) => {
    try {
        if (localStorage.getItem(TOUR_STORAGE_KEY) === '1') return false;
    } catch {
        return false;
    }
    const ageDays = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60 * 24);
    return ageDays <= NEW_ACCOUNT_DAYS;
};

export const markTourSeen = () => {
    try {
        localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
        // Sem armazenamento (ex: aba anônima): o tour pode aparecer de novo.
    }
};

const Pro = () => (
    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-700 bg-amber-100 dark:text-amber-300 dark:bg-amber-500/15 px-2 py-0.5 rounded-full align-middle">
        <Lock className="w-3 h-3" /> PRO
    </span>
);

interface Step {
    visual: React.ReactNode;
    title: string;
    text: React.ReactNode;
}

const Img = ({ src }: { src: string }) => <img src={src} alt="" className="w-20 h-20 rounded-3xl shadow-xl" />;

const Num = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <span className="flex items-start gap-2.5">
        <span className="w-6 h-6 rounded-lg bg-brand dark:bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">{n}</span>
        <span>{children}</span>
    </span>
);

// Exemplo visual: frete de R$ 1.000 dividido no padrão 40/40/20.
const DivisionExample = () => (
    <div className="w-full max-w-[17rem] rounded-2xl bg-slate-50 dark:bg-slate-800 p-4 text-left shadow-inner">
        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">Exemplo: frete de R$ 1.000</p>
        {[
            { label: 'Empresa', pct: 40, color: 'bg-brand' },
            { label: 'Motorista', pct: 40, color: 'bg-emerald-500' },
            { label: 'Reserva', pct: 20, color: 'bg-amber-500' },
        ].map((r) => (
            <div key={r.label} className="mt-2.5">
                <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                    <span>{r.label} · {r.pct}%</span>
                    <span>R$ {r.pct * 10},00</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div className={`h-full rounded-full ${r.color}`} style={{ width: `${r.pct}%` }} />
                </div>
            </div>
        ))}
    </div>
);

const STEPS: Step[] = [
    {
        visual: <img src={brandLogo('/logo-official.png')} alt="Control Frete" className="h-16 w-auto object-contain" />,
        title: 'Bem-vindo ao Control Frete',
        text: 'Aqui você anota seus fretes e gastos e descobre quanto sobra de verdade no seu bolso. Veja em 1 minuto como funciona.',
    },
    {
        visual: (
            <div className="w-20 h-20 rounded-full bg-brand text-white flex items-center justify-center shadow-xl shadow-brand/30">
                <Plus className="w-10 h-10" />
            </div>
        ),
        title: 'O botão + é o principal',
        text: (
            <>
                Ele fica no canto da tela inicial. Por ele você lança:
                <span className="mt-3 grid gap-2 text-left">
                    <span className="flex items-center gap-2"><Truck className="w-4 h-4 text-brand shrink-0" /> <span><b>Novo Frete</b>: cliente, data e valor</span></span>
                    <span className="flex items-center gap-2"><Fuel className="w-4 h-4 text-red-500 shrink-0" /> <span><b>Despesa</b>: diesel, pedágio, manutenção</span></span>
                    <span className="flex items-center gap-2"><Coins className="w-4 h-4 text-emerald-500 shrink-0" /> <span><b>Entrada Extra</b>: qualquer outro dinheiro</span></span>
                </span>
            </>
        ),
    },
    {
        visual: <Img src="/assets/nav-icons/icon-inicio.webp" />,
        title: 'Início: seu resumo',
        text: (
            <>
                Faturamento da semana e do mês e o saldo líquido, que é o que sobrou depois das despesas. Dá também para definir uma meta do mês. <Pro />
            </>
        ),
    },
    {
        visual: <Img src="/assets/nav-icons/icon-contas.webp" />,
        title: 'Contas: o que receber e o que pagar',
        text: 'Veja os fretes que ainda não foram pagos e cadastre suas contas. O app avisa antes de vencer.',
    },
    {
        visual: <Img src="/assets/nav-icons/icon-historico.webp" />,
        title: 'Histórico: todos os seus fretes',
        text: (
            <>
                Procure e edite qualquer lançamento. No PRO, gere o recibo em PDF para o cliente e veja o histórico completo (no gratuito, só os últimos 30 dias). <Pro />
            </>
        ),
    },
    {
        visual: (
            <div className="flex gap-3">
                <Img src="/assets/dashboard-icons/icon-lucro.webp" />
                <Img src="/assets/dashboard-icons/icon-caminhoes.webp" />
            </div>
        ),
        title: 'Simular lucro e cuidar da frota',
        text: (
            <>
                <b>Simular Lucro</b>: antes de aceitar um frete, veja se ele vale a pena.
                <span className="block mt-2">
                    <b>Frota</b>: caminhões, motoristas, manutenção, consumo de diesel e aviso de documentos vencendo. <Pro />
                </span>
            </>
        ),
    },
    {
        visual: <DivisionExample />,
        title: 'Como o app divide cada frete',
        text: (
            <>
                Cada frete é dividido sozinho em partes, e você escolhe as porcentagens:
                <span className="mt-3 grid gap-1.5 text-left">
                    <span><b>Empresa</b>: caminhão e negócio (diesel, parcela, seguro).</span>
                    <span><b>Motorista</b>: o pagamento de quem dirige.</span>
                    <span><b>Reserva</b>: guardado para manutenção e imprevistos.</span>
                </span>
            </>
        ),
    },
    {
        visual: <Img src="/assets/nav-icons/icon-ajustes.webp" />,
        title: 'Configure a sua divisão',
        text: (
            <span className="grid gap-2.5 text-left">
                <Num n={1}>Toque em <b>Ajustes</b>, no menu de baixo.</Num>
                <Num n={2}>Em <b>Porcentagens Padrão</b>, troque os números. A soma precisa dar <b>100%</b>.</Num>
                <Num n={3}>Quer outra parte, como "Sócio" ou "Pedágio"? Toque em <b>Adicionar Categoria</b>. Dá também para mudar os nomes.</Num>
                <Num n={4}>Desça até o fim e toque em <b>Salvar Tudo</b>.</Num>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                    Dica: ao lançar um frete, dá para mudar a divisão só daquele frete. E tocando em <b>Saldo Líquido</b> no Início, você vê quanto cada parte somou no mês.
                </span>
            </span>
        ),
    },
    {
        visual: (
            <div className="w-20 h-20 rounded-3xl bg-brand/10 text-brand dark:text-brand-300 flex items-center justify-center shadow-xl">
                <FileText className="w-10 h-10" />
            </div>
        ),
        title: 'Seus dados no recibo',
        text: (
            <span className="grid gap-2.5 text-left">
                <span>Ainda em <b>Ajustes</b>, preencha <b>Dados para Recibo</b> e <b>Endereço do Emissor</b>:</span>
                <span>nome ou empresa, CPF ou CNPJ, telefone e endereço. Eles saem no recibo que você manda ao cliente. O logotipo da empresa é do PRO. <Pro /></span>
                <span>Depois toque em <b>Salvar Tudo</b>.</span>
            </span>
        ),
    },
    {
        visual: <Img src="/assets/nav-icons/icon-ajustes.webp" />,
        title: 'Mais coisas em Ajustes',
        text: (
            <>
                Tema escuro, Parceiros com descontos e o suporte por chamado. <Pro />
                <span className="block mt-2">Quer ver este tour de novo? Ele também fica em Ajustes, em Suporte & Ajuda.</span>
            </>
        ),
    },
];

interface AppTourProps {
    hasFreight: boolean;
    onClose: () => void;
    onAddFreight: () => void;
}

export const AppTour: React.FC<AppTourProps> = ({ hasFreight, onClose, onAddFreight }) => {
    const [i, setI] = useState(0);
    const step = STEPS[i];
    const last = i === STEPS.length - 1;

    const close = () => {
        markTourSeen();
        onClose();
    };

    return (
        <div
            className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-300"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-title"
        >
            <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between px-5 pt-5">
                    <div className="flex gap-1.5" aria-label={`Passo ${i + 1} de ${STEPS.length}`}>
                        {STEPS.map((_, n) => (
                            <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? 'w-6 bg-brand dark:bg-blue-500' : n < i ? 'w-1.5 bg-brand/50' : 'w-1.5 bg-slate-200 dark:bg-slate-700'}`} />
                        ))}
                    </div>
                    <button onClick={close} className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-2 py-1 flex items-center gap-1">
                        Pular <X className="w-4 h-4" />
                    </button>
                </div>

                <div key={i} className="px-6 pt-8 pb-4 text-center overflow-y-auto min-h-[24rem] sm:min-h-[22rem] animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="flex justify-center mb-6 min-h-[5rem] items-center">{step.visual}</div>
                    <h2 id="tour-title" className="text-xl font-black text-slate-900 dark:text-white tracking-tight">{step.title}</h2>
                    <div className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{step.text}</div>
                </div>

                <div className="p-5 pt-3 flex gap-2 shrink-0">
                    {i > 0 && (
                        <button
                            onClick={() => setI(i - 1)}
                            aria-label="Voltar"
                            className="px-4 py-3.5 rounded-2xl font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                    )}
                    <button
                        onClick={() => {
                            if (!last) return setI(i + 1);
                            close();
                            if (!hasFreight) onAddFreight();
                        }}
                        className="flex-1 py-3.5 font-bold bg-brand hover:bg-brand-hover text-white rounded-2xl shadow-lg shadow-brand/20 active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                        {last ? (hasFreight ? 'Começar' : 'Lançar meu primeiro frete') : i === 0 ? 'Ver como funciona' : 'Próximo'}
                        <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </div>
    );
};
