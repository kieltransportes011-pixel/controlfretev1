import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, TrendingDown, TrendingUp } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Card } from '../Card';
import { formatCurrency } from '../../utils';
import type { ProfitSummary } from '../../utils/dashboardSummary';
import { freightTag } from '../../utils/dashboardSummary';
import type { Freight } from '../../types';

const label = 'text-[10px] font-black uppercase tracking-[0.16em]';
const shortBRL = (v: number) => formatCurrency(v).replace(/,00$/, '');

// 1. Lucro do mês, com faturamento, gastos, custo por km, comparação e meta.
export const ProfitHero: React.FC<{ s: ProfitSummary; goal?: number; onViewGoals: () => void; onOpenClosure: () => void }> = ({ s, goal, onViewGoals, onOpenClosure }) => {
  const { current, diff } = s;
  const hasPrev = s.previous.income > 0 || s.previous.expenses > 0;
  const third = s.costPerKm !== null
    ? { t: 'Custo/km', v: formatCurrency(s.costPerKm) }
    : { t: 'Fretes', v: String(current.freightCount) };
  return (
    <div data-testid="lucro-mes" className="rounded-3xl p-5 sm:p-6 text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-xl shadow-blue-900/20">
      <button onClick={onOpenClosure} className="w-full text-left">
        <p className={`${label} text-blue-300`}>Lucro de {s.monthName}</p>
        <p className={`text-[34px] leading-tight font-black mt-1 ${current.profit < 0 ? 'text-red-300' : ''}`}>{formatCurrency(current.profit)}</p>
        {hasPrev ? (
          <p className={`text-xs font-extrabold flex items-center gap-1 ${diff >= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
            {diff >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            {shortBRL(Math.abs(diff))} {diff >= 0 ? 'a mais' : 'a menos'} que {s.previousMonthName}
          </p>
        ) : (
          <p className="text-xs font-bold text-blue-200/80">Faturamento menos gastos do mês</p>
        )}
      </button>
      <div className="grid grid-cols-3 gap-2 mt-4">
        {[{ t: 'Faturou', v: shortBRL(current.income) }, { t: 'Gastou', v: shortBRL(current.expenses) }, third].map(x => (
          <div key={x.t} className="bg-white/10 rounded-xl px-3 py-2.5 min-w-0">
            <p className="text-[11px] font-bold text-blue-100/80">{x.t}</p>
            <p className="text-sm font-black truncate">{x.v}</p>
          </div>
        ))}
      </div>
      <button onClick={onViewGoals} className="w-full mt-4 text-left" data-testid="meta-mes">
        {s.goalPct !== null && goal ? (
          <>
            <div className="flex justify-between text-[11px] font-extrabold text-blue-100/80">
              <span>Meta do mês: {shortBRL(goal)}</span><span>{s.goalPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden mt-1.5">
              <div className={`h-full rounded-full ${s.goalPct >= 100 ? 'bg-emerald-400' : 'bg-blue-400'}`} style={{ width: `${Math.min(100, s.goalPct)}%` }} />
            </div>
          </>
        ) : (
          <span className="text-[11px] font-extrabold text-blue-200 flex items-center gap-1">Definir meta do mês <ArrowRight className="w-3 h-3" /></span>
        )}
      </button>
    </div>
  );
};

// 2. A receber e saldo desde o início.
export const MoneyRow: React.FC<{ toReceive: { total: number; count: number; overdueCount: number; overdue: number }; balance: number; onViewReceivables: () => void; onOpenBalance: () => void }> = ({ toReceive, balance, onViewReceivables, onOpenBalance }) => (
  <div className="grid grid-cols-2 gap-3">
    <Card onClick={onViewReceivables} className="cursor-pointer !p-4" >
      <div data-testid="a-receber">
        <p className={`${label} text-slate-400`}>A receber</p>
        <p className="text-lg font-black text-slate-800 dark:text-white mt-1">{shortBRL(toReceive.total)}</p>
        <p className={`text-[11px] font-extrabold mt-0.5 ${toReceive.overdueCount > 0 ? 'text-red-500' : 'text-slate-400'}`}>
          {toReceive.overdueCount > 0
            ? `${toReceive.overdueCount} ${toReceive.overdueCount === 1 ? 'atrasado' : 'atrasados'}`
            : toReceive.count > 0 ? `${toReceive.count} ${toReceive.count === 1 ? 'frete' : 'fretes'} em aberto` : 'Nada pendente'}
        </p>
      </div>
    </Card>
    <Card onClick={onOpenBalance} className="cursor-pointer !p-4">
      <p className={`${label} text-slate-400`}>Saldo total</p>
      <p className={`text-lg font-black mt-1 ${balance >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>{shortBRL(balance)}</p>
      <p className="text-[11px] font-extrabold text-slate-400 mt-0.5">desde o início</p>
    </Card>
  </div>
);

// 3. Avisos: mostra só o primeiro que aparecer; os outros ficam atrás de "ver mais".
// Cada aviso decide sozinho se aparece (alguns dependem de dados que chegam depois),
// então contamos o que de fato foi desenhado.
export const AlertSlot: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setCount(el.children.length);
    update();
    const obs = new MutationObserver(update);
    obs.observe(el, { childList: true });
    return () => obs.disconnect();
  }, []);
  const extra = Math.max(0, count - 1);
  return (
    <div className={count === 0 ? 'hidden' : 'space-y-2'} data-testid="avisos">
      <div ref={ref} className={open ? 'space-y-3' : '[&>*:not(:first-child)]:hidden'}>{children}</div>
      {extra > 0 && (
        <button onClick={() => setOpen(o => !o)} data-testid="mais-avisos" className="w-full flex items-center justify-center gap-1 text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 py-1">
          {open ? <>Mostrar só o principal <ChevronUp className="w-3.5 h-3.5" /></> : <>Mais {extra} {extra === 1 ? 'aviso' : 'avisos'} <ChevronDown className="w-3.5 h-3.5" /></>}
        </button>
      )}
    </div>
  );
};

// 4. Últimos 6 meses: faturamento x gastos.
export const MonthsChart: React.FC<{ data: { name: string; faturamento: number; gastos: number }[]; onOpenClosure: () => void }> = ({ data, onOpenClosure }) => {
  const empty = data.every(d => d.faturamento === 0 && d.gastos === 0);
  return (
    <Card className="!p-4 sm:!p-5" >
      <div className="flex justify-between items-center">
        <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-[0.12em]">Últimos 6 meses</h3>
        <button onClick={onOpenClosure} className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">Fechamento</button>
      </div>
      {empty ? (
        <p className="text-xs font-bold text-slate-400 text-center py-10">O gráfico aparece quando você lançar fretes e gastos.</p>
      ) : (
        <div className="h-44 mt-3 text-slate-100 dark:text-slate-800" data-testid="grafico-6-meses">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={3} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="currentColor" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: '#94a3b8' }} />
              <YAxis hide />
              <Tooltip cursor={{ fill: 'currentColor', opacity: 0.5 }} formatter={(v: number, n: string) => [formatCurrency(v), n === 'faturamento' ? 'Faturamento' : 'Gastos']}
                contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', fontWeight: 700, fontSize: 12 }} />
              <Bar dataKey="faturamento" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={16} />
              <Bar dataKey="gastos" fill="#fca5a5" radius={[4, 4, 0, 0]} maxBarSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex gap-4 mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-blue-500 inline-block" />Faturamento</span>
        <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm bg-red-300 inline-block" />Gastos</span>
      </div>
    </Card>
  );
};

// 5. Últimos fretes.
const tagClass = {
  paid: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  open: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  late: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

export const LatestFreights: React.FC<{ freights: Freight[]; onViewAll: () => void; onAddFreight: () => void }> = ({ freights, onViewAll, onAddFreight }) => (
  <Card className="!p-4 sm:!p-5">
    <div className="flex justify-between items-center">
      <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-[0.12em]">Últimos fretes</h3>
      {freights.length > 0 && <button onClick={onViewAll} className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">Ver todos</button>}
    </div>
    {freights.length === 0 ? (
      <button onClick={onAddFreight} className="w-full text-xs font-bold text-slate-400 text-center py-6">Nenhum frete ainda. Toque para lançar o primeiro.</button>
    ) : (
      <div className="mt-1 divide-y divide-slate-100 dark:divide-slate-800" data-testid="ultimos-fretes">
        {freights.map(f => {
          const tag = freightTag(f);
          const route = f.origin && f.destination ? `${f.origin} → ${f.destination}` : (f.client || 'Frete');
          return (
            <button key={f.id} onClick={onViewAll} className="w-full flex justify-between items-center gap-3 py-3 text-left">
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-slate-800 dark:text-white truncate">{route}</p>
                <p className="text-[11px] font-bold text-slate-400 truncate">{f.origin && f.destination ? `${f.client || 'Cliente'} · ` : ''}{f.date.slice(8, 10)}/{f.date.slice(5, 7)}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[13px] font-extrabold text-slate-800 dark:text-white">{shortBRL(f.totalValue)}</p>
                <span className={`inline-block mt-0.5 text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${tagClass[tag.kind]}`}>{tag.label}</span>
              </div>
            </button>
          );
        })}
      </div>
    )}
  </Card>
);

// 6. Atalhos em grade.
export interface Shortcut { key: string; label: string; icon: string | React.ReactNode; onClick: () => void; badge?: number }

export const ShortcutGrid: React.FC<{ items: Shortcut[] }> = ({ items }) => (
  <div className="space-y-2">
    <h2 className={`${label} text-slate-400 dark:text-slate-500 px-1`}>Atalhos</h2>
    <div className="grid grid-cols-3 md:grid-cols-6 gap-2.5" data-testid="atalhos">
      {items.map(it => (
        <button key={it.key} onClick={it.onClick} className="relative glass-card !p-0 py-3 px-1 flex flex-col items-center gap-1.5 hover:border-brand/40 transition-colors">
          {typeof it.icon === 'string' ? <img src={it.icon} alt="" className="w-9 h-9 rounded-lg mt-3" /> : <span className="w-9 h-9 rounded-lg mt-3 flex items-center justify-center">{it.icon}</span>}
          <span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-200 mb-3 leading-tight text-center">{it.label}</span>
          {!!it.badge && <span className="absolute top-1.5 right-1.5 bg-red-500 text-white text-[9px] font-black min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center">{it.badge}</span>}
        </button>
      ))}
    </div>
  </div>
);
