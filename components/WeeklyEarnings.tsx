// "Ganhos da semana" das rotas porta a porta. Lê os fretes do "Fechar o dia" (nada novo no banco).
import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, FileDown, Loader2 } from 'lucide-react';
import type { AppSettings, Expense, Freight } from '../types';
import { formatCurrency } from '../utils';
import { RouteWeek, WEEKDAY_SHORT, addDays, dayNumber, latestRouteWeek, routeWeek, weekLabel, weekStart } from '../utils/routeWeek';
import { formatDuration, localDateKey } from '../utils/deliveryRoute';

interface Props {
  freights: Freight[];
  expenses: Expense[];
  settings?: AppSettings;
  driverName?: string;
  onBack: () => void;
}

const money = (v: number | null) => (v === null ? '—' : formatCurrency(v));

export const WeeklyEarnings: React.FC<Props> = ({ freights, expenses, settings, driverName, onBack }) => {
  const today = localDateKey();
  const thisWeek = weekStart(today);
  const [start, setStart] = useState(() => latestRouteWeek(freights, today));
  const [busy, setBusy] = useState(false);
  const w: RouteWeek = useMemo(() => routeWeek(freights, expenses, start), [freights, expenses, start]);
  const max = Math.max(1, ...w.days.map(d => d.packages));

  const pdf = async () => {
    setBusy(true);
    try {
      const [{ buildRouteWeekPdf }, { saveOrShareFile }] = await Promise.all([import('../utils/pdfDocs'), import('../utils/saveFile')]);
      const blob = await buildRouteWeekPdf({ week: w, period: weekLabel(w.start), driver: driverName, settings });
      await saveOrShareFile(blob, `conferencia-rotas-${w.start}.pdf`, 'Conferência da semana');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-32 space-y-5 animate-fadeIn md:max-w-2xl" data-testid="ganhos-semana">
      <div>
        <button onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-slate-500 mb-3"><ArrowLeft className="w-4 h-4" /> Voltar</button>
        <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight">Ganhos da semana</h1>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400 mt-1">Rotas porta a porta</p>
      </div>

      <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl px-2 py-1.5">
        <button onClick={() => setStart(addDays(start, -7))} className="p-2 text-slate-500" aria-label="Semana anterior" data-testid="semana-anterior"><ChevronLeft className="w-5 h-5" /></button>
        <p className="font-black text-slate-800 dark:text-white" data-testid="semana-titulo">{start === thisWeek ? 'Esta semana · ' : ''}{weekLabel(start)}</p>
        <button onClick={() => setStart(addDays(start, 7))} disabled={start >= thisWeek} className="p-2 text-slate-500 disabled:opacity-30" aria-label="Próxima semana" data-testid="semana-proxima"><ChevronRight className="w-5 h-5" /></button>
      </div>

      {w.workedDays === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center" data-testid="semana-vazia">
          <p className="font-bold text-slate-700 dark:text-slate-200">Nenhuma rota fechada nesta semana</p>
          <p className="text-sm text-slate-500 mt-1">Quando você usa "Fechar o dia" na Minha rota de hoje, o dia aparece aqui com pacotes, horas e valor.</p>
        </div>
      ) : (<>
        <div className="rounded-3xl p-5 text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-xl shadow-blue-900/20" data-testid="semana-resumo">
          <p className="text-[11px] font-black tracking-[0.18em] text-blue-300 uppercase">Ganhou na semana</p>
          <p className="mt-1 text-4xl font-black">{formatCurrency(w.gross)}</p>
          <p className="text-sm text-slate-300 mt-1">{w.costs > 0 ? `Sobrou ${formatCurrency(w.net)} tirando abastecimento e pedágio` : 'Sem abastecimento ou pedágio lançado nesta semana'}</p>
          <div className="grid grid-cols-3 gap-2 text-sm mt-3">
            <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Pacotes</span><b>{w.packages}</b></div>
            <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Dias</span><b>{w.workedDays}</b></div>
            <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Na rua</span><b>{formatDuration(w.minutes)}</b></div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2" data-testid="semana-medias">
          {([['Por pacote', money(w.perPackage)], ['Por hora', money(w.perHour)], ['Por km', w.perKm === null ? 'Sem km' : money(w.perKm)], ['Devolvidos', `${w.returns} ${w.returns === 1 ? 'pacote' : 'pacotes'}`]] as [string, string][]).map(([l, v]) => (
            <div key={l} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5">
              <span className="block text-xs font-semibold text-slate-500">{l}</span>
              <b className="text-xl text-slate-800 dark:text-white">{v}</b>
            </div>
          ))}
        </div>

        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">Pacotes por dia</p>
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4">
            <div className="flex items-end gap-2 h-36" data-testid="semana-grafico" role="img" aria-label={`Pacotes por dia: ${w.days.map((d, i) => `${WEEKDAY_SHORT[i]} ${d.packages}`).join(', ')}`}>
              {w.days.map((d, i) => (
                <div key={d.date} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200">{d.packages || ''}</span>
                  <span className={`w-full rounded-t-lg rounded-b ${d.packages ? 'bg-brand dark:bg-blue-500' : 'bg-slate-100 dark:bg-slate-800'}`} style={{ height: d.packages ? `${Math.max(8, (d.packages / max) * 80)}%` : '4px' }} />
                  <span className="text-[11px] font-bold text-slate-400">{WEEKDAY_SHORT[i]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">Dia a dia</p>
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl px-4 divide-y divide-slate-100 dark:divide-slate-800" data-testid="semana-dias">
            {w.days.filter(d => d.routes).map(d => (
              <div key={d.date} className="flex items-center gap-3 py-3.5" data-testid="semana-dia">
                <div className="w-11 text-center shrink-0"><span className="block text-[11px] font-black text-slate-400">{WEEKDAY_SHORT[w.days.indexOf(d)]}</span><b className="text-xl text-slate-800 dark:text-white">{dayNumber(d.date)}</b></div>
                <div className="flex-1 min-w-0">
                  <p className="font-black text-slate-800 dark:text-white text-[15px]">{d.packages} pacotes · {d.deliveredStops} paradas</p>
                  <p className="text-xs text-slate-500">{formatDuration(d.minutes)} na rua{d.km ? ` · ${Math.round(d.km)} km` : ''}{d.returns ? <span className="text-amber-600"> · {d.returns} devolvidos</span> : null}{d.clients.length ? ` · ${d.clients.join(', ')}` : ''}</p>
                </div>
                <div className="text-right shrink-0">
                  <b className="text-slate-800 dark:text-white">{formatCurrency(d.gross)}</b>
                  {d.packages > 0 && <p className="text-xs text-slate-500">{formatCurrency(d.gross / d.packages)}/pct</p>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <button onClick={pdf} disabled={busy} className="w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black flex items-center justify-center gap-2 disabled:opacity-60" data-testid="semana-pdf">
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileDown className="w-5 h-5" />} Baixar PDF para conferir
        </button>
        <p className="text-xs text-slate-500 text-center -mt-2">Para bater com o que a plataforma pagou na semana.</p>
      </>)}
    </div>
  );
};

export default WeeklyEarnings;
