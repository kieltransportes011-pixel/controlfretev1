import React, { useState, useMemo } from 'react';
import { Freight, Expense, AppSettings, ExpenseCategory, ExtraIncome, AccountPayable } from '../types';
import { formatCurrency, formatDate } from '../utils';
import { FREE_HISTORY_DAYS, freeHistoryCutoff } from '../utils/freePlan';
import {
  buildItems, HistItem, HistFilter, Period, inPeriod, matchesFilter, matchesSearch, periodSummary, groupByDay,
  freightTag, monthKeyOf, shiftMonthKey, monthLabel, dayLabel, routeOf, monthFullyLocked, CATEGORY_LABEL, SOURCE_LABEL,
} from '../utils/historyView';
import { openValue } from '../utils/finance';
import {
  CalendarRange, ArrowUpCircle, Trash2, AlertTriangle, X, Printer, Pencil, Fuel, Wrench, Receipt, Utensils, Tag,
  CalendarDays, FileText, FileSpreadsheet, Lock, ChevronLeft, ChevronRight, Search, Truck, ArrowDownCircle, ScanLine,
} from 'lucide-react';
import { Button } from './Button';
import { ReceiptModal } from './ReceiptModal';
import { MonthlyClosureModal } from './MonthlyClosureModal';
import { buildAccountingCsv, AccountingRow } from '../utils/accountingExport';
import { saveOrShareFile } from '../utils/saveFile';

interface HistoryProps {
  freights: Freight[];
  expenses: Expense[];
  extraIncomes?: ExtraIncome[];
  accountsPayable?: AccountPayable[];
  onDeleteFreight: (id: string) => void;
  onDeleteExpense: (id: string) => void;
  onDeleteExtraIncome?: (id: string) => void;
  onEditFreight: (freight: Freight) => void;
  settings?: AppSettings;
  isPremium?: boolean;
  onRequestUpgrade?: () => void;
  onScanFreight?: (freight: Freight) => void; // só aparece quando o digitalizador está liberado
}

const shortBRL = (v: number) => formatCurrency(v).replace(/,00$/, '');
// "da Empresa", "do Motorista", "da Reserva"
const FROM: Record<string, string> = { COMPANY: 'da Empresa', DRIVER: 'do Motorista', RESERVE: 'da Reserva' };
const TO: Record<string, string> = { COMPANY: 'a Empresa', DRIVER: 'o Motorista', RESERVE: 'a Reserva' };
const signed = (v: number) => `${v < 0 ? '−' : '+'}${shortBRL(Math.abs(v))}`;

const FILTERS: { key: HistFilter; label: string }[] = [
  { key: 'ALL', label: 'Tudo' },
  { key: 'FREIGHTS', label: 'Fretes' },
  { key: 'EXPENSES', label: 'Gastos' },
  { key: 'RECEIVABLE', label: 'A receber' },
];

const TAG_STYLE: Record<string, string> = {
  'pago': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'parcial': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  'a receber': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
};

const categoryIcon = (category?: ExpenseCategory) => {
  const cls = 'w-4 h-4 text-red-500 dark:text-red-400';
  switch (category) {
    case 'FUEL': return <Fuel className={cls} />;
    case 'MAINTENANCE': return <Wrench className={cls} />;
    case 'TOLL': return <Receipt className={cls} />;
    case 'FOOD': return <Utensils className={cls} />;
    case 'OTHER': return <Tag className={cls} />;
    default: return <ArrowDownCircle className={cls} />;
  }
};

export const History: React.FC<HistoryProps> = ({
  freights,
  expenses,
  extraIncomes = [],
  accountsPayable = [],
  onDeleteFreight,
  onDeleteExpense,
  onDeleteExtraIncome,
  onEditFreight,
  settings,
  isPremium,
  onRequestUpgrade,
  onScanFreight
}) => {
  const currentMonth = useMemo(() => monthKeyOf(new Date()), []);
  const [period, setPeriod] = useState<Period>({ kind: 'MONTH', month: currentMonth });
  const [typeFilter, setTypeFilter] = useState<HistFilter>('ALL');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const [itemToDelete, setItemToDelete] = useState<{ id: string; kind: HistItem['kind'] } | null>(null);
  const [receiptFreight, setReceiptFreight] = useState<Freight | null>(null);
  const [showClosure, setShowClosure] = useState(false);
  const [exporting, setExporting] = useState(false);

  const freeCutoff = useMemo(() => freeHistoryCutoff(), []);

  const allItems = useMemo(
    () => buildItems(freights, expenses, extraIncomes, accountsPayable),
    [freights, expenses, extraIncomes, accountsPayable],
  );

  // Tudo do período (o resumo do topo usa esta lista; chips e busca não mexem nele).
  const periodItems = useMemo(
    () => allItems.filter(i => inPeriod(i.date, period) && (isPremium || !i.date || i.date >= freeCutoff)),
    [allItems, period, isPremium, freeCutoff],
  );
  const hiddenOldCount = useMemo(
    () => (isPremium ? 0 : allItems.filter(i => inPeriod(i.date, period) && i.date && i.date < freeCutoff).length),
    [allItems, period, isPremium, freeCutoff],
  );
  const lockedMonth = !isPremium && period.kind === 'MONTH' && monthFullyLocked(period.month, freeCutoff);

  // O que aparece na lista (e o que a planilha e o PDF levam).
  const visibleItems = useMemo(
    () => periodItems.filter(i => matchesFilter(i, typeFilter) && matchesSearch(i, query)),
    [periodItems, typeFilter, query],
  );
  const summary = useMemo(() => periodSummary(periodItems), [periodItems]);
  const days = useMemo(() => groupByDay(visibleItems), [visibleItems]);

  const periodName = period.kind === 'MONTH'
    ? monthLabel(period.month)
    : `${period.start ? formatDate(period.start) : 'Início'} até ${period.end ? formatDate(period.end) : 'hoje'}`;

  const goMonth = (delta: number) => {
    const base = period.kind === 'MONTH' ? period.month : currentMonth;
    setPeriod({ kind: 'MONTH', month: shiftMonthKey(base, delta) });
    setExpanded(null);
  };

  const handleExportSpreadsheet = async () => {
    if (!isPremium) { onRequestUpgrade?.(); return; }
    setExporting(true);
    try {
      const rows: AccountingRow[] = visibleItems.map(({ kind, raw: i }) => {
        if (kind === 'FREIGHT') return { date: i.date, kind: 'FRETE', description: i.client || 'Frete', origin: i.origin, destination: i.destination, value: i.totalValue || 0, received: i.receivedValue ?? 0, pending: i.pendingValue ?? 0, status: i.status || 'PAID' };
        if (kind === 'EXTRA') return { date: i.date, kind: 'ENTRADA_EXTRA', description: i.description, value: i.value || 0 };
        if (kind === 'BILL') return { date: i.due_date, kind: 'CONTA_PAGA', category: i.category, description: i.description, value: i.value || 0 };
        return { date: i.date, kind: 'DESPESA', category: i.category, description: i.description, value: i.value || 0 };
      });
      const csv = buildAccountingCsv(rows, { name: settings?.issuerName, doc: settings?.issuerDoc, period: periodName });
      const stamp = period.kind === 'MONTH' ? period.month : new Date().toISOString().slice(0, 10);
      await saveOrShareFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `control-frete-contador-${stamp}.csv`, 'Planilha para o contador');
    } finally {
      setExporting(false);
    }
  };

  const confirmDelete = () => {
    if (!itemToDelete) return;
    // Conta paga não se apaga aqui: ela é reaberta na tela Contas.
    if (itemToDelete.kind === 'EXTRA') onDeleteExtraIncome?.(itemToDelete.id);
    else if (itemToDelete.kind === 'FREIGHT') onDeleteFreight(itemToDelete.id);
    else if (itemToDelete.kind === 'EXPENSE') onDeleteExpense(itemToDelete.id);
    setItemToDelete(null);
    setExpanded(null);
  };

  const smallBtn = 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide border transition-colors disabled:opacity-60';
  const actBtn = 'flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wide bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';

  const renderRow = (item: HistItem) => {
    const r: any = item.raw;
    const key = `${item.kind}-${item.id}`;
    const open = expanded === key;
    let icon: React.ReactNode;
    let sub = '';
    let tag: string | null = null;

    if (item.kind === 'FREIGHT') {
      icon = <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      tag = freightTag(r);
      sub = routeOf(r) || 'Sem rota informada';
    } else if (item.kind === 'EXTRA') {
      icon = <ArrowUpCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      sub = `Entrada extra${SOURCE_LABEL[r.source] ? ` · foi para ${TO[r.source]}` : ''}`;
    } else if (item.kind === 'EXPENSE') {
      icon = categoryIcon(r.category);
      sub = `${CATEGORY_LABEL[r.category] || 'Gasto'}${SOURCE_LABEL[r.source] ? ` · saiu ${FROM[r.source]}` : ''}`;
    } else {
      icon = <FileText className="w-4 h-4 text-red-500 dark:text-red-400" />;
      sub = `Conta paga${SOURCE_LABEL[r.payment_source] ? ` · saiu ${FROM[r.payment_source]}` : ''}`;
    }

    return (
      <div key={key} className="border-t border-slate-100 dark:border-slate-700/60 first:border-t-0">
        <button
          onClick={() => setExpanded(open ? null : key)}
          aria-expanded={open}
          data-testid={`hist-row-${item.id}`}
          className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors"
        >
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.isIncome ? 'bg-blue-50 dark:bg-blue-900/30' : 'bg-red-50 dark:bg-red-900/30'}`}>
            {icon}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-extrabold text-slate-800 dark:text-white truncate">{item.title}</p>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">{sub}</p>
          </div>
          <div className="text-right shrink-0">
            <p className={`text-sm font-black whitespace-nowrap ${item.isIncome ? 'text-slate-900 dark:text-white' : 'text-red-600 dark:text-red-400'}`}>
              {signed(item.isIncome ? item.value : -item.value)}
            </p>
            {tag && <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wide whitespace-nowrap ${TAG_STYLE[tag]}`}>{tag === 'parcial' ? `falta ${shortBRL(openValue(r))}` : tag}</span>}
          </div>
        </button>

        {open && (
          <div className="bg-slate-50 dark:bg-slate-900/40 border-t border-dashed border-slate-200 dark:border-slate-700 px-3.5 py-3 sm:pl-[60px] animate-fadeIn">
            {item.kind === 'FREIGHT' && (
              <>
                <div className="grid grid-cols-3 gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <div>Empresa<b className="block text-sm text-slate-800 dark:text-white">{shortBRL(r.companyValue || 0)}</b></div>
                  <div>Motorista<b className="block text-sm text-blue-600 dark:text-blue-400">{shortBRL(r.driverValue || 0)}</b></div>
                  <div>Reserva<b className="block text-sm text-slate-800 dark:text-white">{shortBRL(r.reserveValue || 0)}</b></div>
                </div>
                {tag !== 'pago' && (
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2">
                    Recebido {shortBRL(r.receivedValue || 0)} · falta <b className="text-amber-700 dark:text-amber-300">{shortBRL(openValue(r))}</b>
                    {r.dueDate ? ` · vence ${formatDate(r.dueDate)}` : ''}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  {onScanFreight && (
                    <button className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-black uppercase tracking-wide bg-blue-600 text-white" onClick={() => onScanFreight(r)} data-testid="digitalizar-nota">
                      <ScanLine className="w-4 h-4" /> Digitalizar nota
                    </button>
                  )}
                  <button className={actBtn} onClick={() => (isPremium ? setReceiptFreight(r) : onRequestUpgrade?.())} title={isPremium ? 'Gerar recibo' : 'Recurso PRO'}>
                    <Printer className="w-3.5 h-3.5" /> Recibo {!isPremium && <Lock className="w-3 h-3" />}
                  </button>
                  <button className={actBtn} onClick={() => onEditFreight(r)}><Pencil className="w-3.5 h-3.5" /> Editar</button>
                  <button className={`${actBtn} !text-red-600 dark:!text-red-400`} onClick={() => setItemToDelete({ id: item.id, kind: item.kind })}><Trash2 className="w-3.5 h-3.5" /> Apagar</button>
                </div>
              </>
            )}
            {(item.kind === 'EXTRA' || item.kind === 'EXPENSE') && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-auto">{formatDate(item.date)}</span>
                <button className={`${actBtn} !text-red-600 dark:!text-red-400`} onClick={() => setItemToDelete({ id: item.id, kind: item.kind })}><Trash2 className="w-3.5 h-3.5" /> Apagar</button>
              </div>
            )}
            {item.kind === 'BILL' && (
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Paga em {formatDate(item.date)}. Para desfazer, reabra a conta na tela Contas.</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const lockedCard = (
    <div
      onClick={onRequestUpgrade}
      className="bg-slate-50 dark:bg-slate-900/50 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-6 text-center cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors group"
    >
      <div className="w-12 h-12 bg-slate-200 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
        <CalendarDays className="w-6 h-6 text-slate-400" />
      </div>
      <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Histórico Antigo Bloqueado</h3>
      <p className="text-xs text-slate-500 mt-1 mb-3">
        O plano gratuito mostra só os últimos {FREE_HISTORY_DAYS} dias.
        {hiddenOldCount > 0 ? ` ${hiddenOldCount} lançamento(s) deste período estão guardados e aparecem quando você virar PRO.` : ' Os meses anteriores aparecem quando você virar PRO.'}
      </p>
      <span className="text-xs font-black text-brand uppercase tracking-widest">Desbloquear Agora</span>
    </div>
  );

  return (
    <div className="pb-24 space-y-4 relative">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-800 dark:text-white">Histórico</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportSpreadsheet}
            disabled={exporting}
            data-testid="exportar-planilha"
            title={isPremium ? 'Baixar planilha do período para o contador' : 'Recurso PRO'}
            className={`${smallBtn} bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Planilha {!isPremium && <Lock className="w-3 h-3" />}
          </button>
          <button
            onClick={() => (isPremium ? setShowClosure(true) : onRequestUpgrade?.())}
            data-testid="relatorio-pdf"
            title={isPremium ? 'Relatório em PDF do período' : 'Recurso PRO'}
            className={`${smallBtn} bg-white text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700`}
          >
            <FileText className="w-3.5 h-3.5" /> PDF {!isPremium && <Lock className="w-3 h-3" />}
          </button>
        </div>
      </header>

      {/* Período: navegador de mês, com o personalizado ao lado */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center justify-between bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-1.5 py-1">
          <button onClick={() => goMonth(-1)} aria-label="Mês anterior" className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={() => period.kind === 'CUSTOM' && setPeriod({ kind: 'MONTH', month: currentMonth })}
            className="text-[15px] font-black text-slate-800 dark:text-white truncate px-1"
            data-testid="mes-atual"
          >
            {period.kind === 'MONTH' ? monthLabel(period.month) : 'Personalizado'}
          </button>
          <button onClick={() => goMonth(1)} aria-label="Próximo mês" className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        <button
          onClick={() => { setPeriod(period.kind === 'CUSTOM' ? { kind: 'MONTH', month: currentMonth } : { kind: 'CUSTOM', start: '', end: '' }); setExpanded(null); }}
          aria-label="Período personalizado"
          title="Escolher datas"
          className={`p-3 rounded-2xl border transition-colors ${period.kind === 'CUSTOM' ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white' : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}`}
        >
          <CalendarRange className="w-5 h-5" />
        </button>
      </div>

      {period.kind === 'CUSTOM' && (
        <div className="grid grid-cols-2 gap-3 animate-fadeIn bg-slate-100 dark:bg-slate-800/50 p-3 rounded-xl">
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">De</label>
            <input
              type="date"
              value={period.start}
              onChange={(e) => setPeriod({ ...period, start: e.target.value })}
              className="w-full p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-white outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Até</label>
            <input
              type="date"
              value={period.end}
              onChange={(e) => setPeriod({ ...period, end: e.target.value })}
              className="w-full p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-white outline-none focus:border-brand"
            />
          </div>
        </div>
      )}

      {/* Resumo do período */}
      {!lockedMonth && (
        <div className="bg-gradient-to-br from-slate-900 to-blue-900 text-white rounded-3xl p-4 shadow-lg" data-testid="resumo-historico">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white/10 rounded-xl p-2.5 min-w-0">
              <p className="text-[11px] font-bold text-slate-300">Entrou</p>
              <p className="text-[15px] font-black text-emerald-300 truncate">{shortBRL(summary.entrou)}</p>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5 min-w-0">
              <p className="text-[11px] font-bold text-slate-300">Saiu</p>
              <p className="text-[15px] font-black text-red-300 truncate">{shortBRL(summary.saiu)}</p>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5 min-w-0">
              <p className="text-[11px] font-bold text-slate-300">Resultado</p>
              <p className={`text-[15px] font-black truncate ${summary.resultado < 0 ? 'text-red-300' : 'text-white'}`}>{summary.resultado < 0 ? '−' : ''}{shortBRL(Math.abs(summary.resultado))}</p>
            </div>
          </div>
          <p className="text-[11px] font-semibold text-slate-300 mt-2.5">
            {periodItems.length} lançamento(s) em {periodName}
            {summary.aReceber > 0 && <> · <span className="text-amber-300 font-bold">{shortBRL(summary.aReceber)} ainda a receber</span></>}
          </p>
        </div>
      )}

      {/* Filtros e busca */}
      {!lockedMonth && (
        <>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {FILTERS.map(f => (
              <button
                key={f.key}
                onClick={() => { setTypeFilter(f.key); setExpanded(null); }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition-colors ${typeFilter === f.key
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                  : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar cliente, rota ou gasto"
              data-testid="busca-historico"
              className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 outline-none focus:border-brand"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Limpar busca" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </>
      )}

      {/* Lista por dia */}
      <div className="space-y-4">
        {lockedMonth ? lockedCard : days.length === 0 ? (periodItems.length === 0 && hiddenOldCount > 0 ? null : (
          <div className="flex flex-col items-center justify-center py-10 text-slate-400 dark:text-slate-500 text-center">
            <div className="bg-slate-100 dark:bg-slate-800 p-4 rounded-full mb-3">
              <CalendarRange className="w-8 h-8 text-slate-300 dark:text-slate-600" />
            </div>
            <p className="text-sm font-semibold">
              {query ? `Nada encontrado para "${query}".` : periodItems.length > 0 ? 'Nada neste filtro.' : `Nenhum lançamento em ${periodName}.`}
            </p>
          </div>
        )) : (
          days.map(day => (
            <div key={day.date}>
              <div className="flex justify-between items-center px-1 mb-1.5 text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
                <span>{dayLabel(day.date)}</span>
                <span className={day.total < 0 ? 'text-red-500 dark:text-red-400' : ''}>{signed(day.total)}</span>
              </div>
              <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm overflow-hidden">
                {day.items.map(renderRow)}
              </div>
            </div>
          ))
        )}

        {!lockedMonth && hiddenOldCount > 0 && lockedCard}
      </div>

      {/* Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-2xl p-6 shadow-2xl scale-100 animate-slideUp">
            <div className="flex justify-between items-start mb-4">
              <div className="bg-red-100 dark:bg-red-900/30 p-3 rounded-full text-red-600 dark:text-red-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <button onClick={() => setItemToDelete(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-2">Confirmar Exclusão</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
              Tem certeza que deseja remover este item do histórico? Esta ação não pode ser desfeita e afetará os cálculos do saldo.
            </p>

            <div className="flex gap-3">
              <Button variant="secondary" fullWidth onClick={() => setItemToDelete(null)}>
                Cancelar
              </Button>
              <Button variant="danger" fullWidth onClick={confirmDelete}>
                Excluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {receiptFreight && settings && (
        <ReceiptModal
          freight={receiptFreight}
          settings={settings}
          onClose={() => setReceiptFreight(null)}
        />
      )}

      {showClosure && settings && (
        <MonthlyClosureModal
          month={period.kind === 'MONTH' ? period.month : undefined}
          customPeriod={period.kind === 'CUSTOM' ? periodName : undefined}
          title={period.kind === 'MONTH' ? 'Fechamento Mensal' : 'Relatório Personalizado'}
          freights={visibleItems.filter(i => i.kind === 'FREIGHT').map(i => i.raw) as Freight[]}
          extraIncomes={visibleItems.filter(i => i.kind === 'EXTRA').map(i => i.raw) as ExtraIncome[]}
          expenses={visibleItems.filter(i => !i.isIncome).map(i => (i.kind === 'BILL' ? { ...i.raw, date: i.raw.due_date } : i.raw)) as Expense[]}
          settings={settings}
          onClose={() => setShowClosure(false)}
        />
      )}
    </div>
  );
};
