import React, { useState, useMemo } from 'react';
import { Freight, Expense, AppSettings, ExpenseCategory, ExtraIncome, AccountPayable } from '../types';
import { formatCurrency, formatDate, getWeekNumber } from '../utils';
import { FREE_HISTORY_DAYS, freeHistoryCutoff } from '../utils/freePlan';
import { CalendarRange, ArrowDownCircle, ArrowUpCircle, Trash2, AlertTriangle, X, Printer, Pencil, Filter, Fuel, Wrench, Receipt, Utensils, Tag, CalendarDays, FileText, FileSpreadsheet, Lock } from 'lucide-react';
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
}

type FilterType = 'ALL' | 'MONTH' | 'WEEK' | 'CUSTOM';
type StatusFilterType = 'ALL' | 'PAID' | 'PARTIAL' | 'PENDING';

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
  onRequestUpgrade
}) => {

  const [filter, setFilter] = useState<FilterType>('ALL');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('ALL');
  const [itemToDelete, setItemToDelete] = useState<{ id: string, type: 'INCOME' | 'EXPENSE' } | null>(null);
  const [receiptFreight, setReceiptFreight] = useState<Freight | null>(null);
  const [showClosure, setShowClosure] = useState(false);

  const freeCutoff = useMemo(() => freeHistoryCutoff(), []);
  const [exporting, setExporting] = useState(false);

  const filteredItems = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const currentWeek = getWeekNumber(now);

    const allItems = [
      ...freights.map(f => ({ ...f, type: 'INCOME' as const, sortDate: new Date(f.date), itemType: 'FREIGHT' })),
      ...extraIncomes.map(e => ({ ...e, type: 'INCOME' as const, sortDate: new Date(e.date), itemType: 'EXTRA' })),
      ...expenses.map(e => ({ ...e, type: 'EXPENSE' as const, sortDate: new Date(e.date), itemType: 'EXPENSE' })),
      ...accountsPayable
        .filter(p => p.status === 'pago')
        .map(p => ({ ...p, type: 'EXPENSE' as const, sortDate: new Date(p.due_date), itemType: 'BILL' }))
    ];

    return allItems.filter(item => {
      // Date Filter logic
      let matchesDate = true;
      const date = item.sortDate;
      const dateStr = (item as any).itemType === 'BILL' ? (item as any).due_date : (item as any).date;

      if (filter === 'MONTH') {
        matchesDate = date.getMonth() === currentMonth && date.getFullYear() === currentYear;
      } else if (filter === 'WEEK') {
        matchesDate = getWeekNumber(date) === currentWeek && date.getFullYear() === currentYear;
      } else if (filter === 'CUSTOM') {
        if (customStart && dateStr < customStart) matchesDate = false;
        if (customEnd && dateStr > customEnd) matchesDate = false;
      }

      // Status Filter logic
      let matchesStatus = true;
      if (statusFilter !== 'ALL') {
        if (item.type === 'EXPENSE') {
          matchesStatus = false; // Hide expenses when filtering by status
        } else {
          // Freight or ExtraIncome
          if ((item as any).itemType === 'EXTRA') {
            // Extras are always "PAID" effectively
            matchesStatus = statusFilter === 'PAID';
          } else {
            const freight = item as Freight;
            const status = freight.status || 'PAID';
            matchesStatus = status === statusFilter;
          }
        }
      }

      // Plano gratuito: só os últimos 30 dias
      const withinFreeWindow = isPremium || !dateStr || dateStr >= freeCutoff;

      return matchesDate && matchesStatus && withinFreeWindow;
    }).sort((a, b) => b.sortDate.getTime() - a.sortDate.getTime());
  }, [freights, expenses, extraIncomes, accountsPayable, filter, statusFilter, customStart, customEnd, isPremium, freeCutoff]);

  // Quantos lançamentos ficaram escondidos pelo limite do plano gratuito
  const hiddenOldCount = useMemo(() => {
    if (isPremium) return 0;
    return [
      ...freights.map(f => f.date),
      ...extraIncomes.map(e => e.date),
      ...expenses.map(e => e.date),
      ...accountsPayable.filter(p => p.status === 'pago').map(p => p.due_date),
    ].filter(d => d && d < freeCutoff).length;
  }, [isPremium, freights, extraIncomes, expenses, accountsPayable, freeCutoff]);

  // Planilha para o contador: exporta exatamente o que o filtro está mostrando.
  const periodLabel = () => {
    const now = new Date();
    if (filter === 'MONTH') return now.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
    if (filter === 'WEEK') return 'Esta semana';
    if (filter === 'CUSTOM') return `${customStart ? formatDate(customStart) : 'Início'} até ${customEnd ? formatDate(customEnd) : 'hoje'}`;
    return 'Todo o período';
  };
  const handleExportSpreadsheet = async () => {
    if (!isPremium) { onRequestUpgrade?.(); return; }
    setExporting(true);
    try {
      const rows: AccountingRow[] = filteredItems.map((i: any) => {
        if (i.itemType === 'FREIGHT') return { date: i.date, kind: 'FRETE', description: i.client || 'Frete', origin: i.origin, destination: i.destination, value: i.totalValue || 0, received: i.receivedValue ?? 0, pending: i.pendingValue ?? 0, status: i.status || 'PAID' };
        if (i.itemType === 'EXTRA') return { date: i.date, kind: 'ENTRADA_EXTRA', description: i.description, value: i.value || 0 };
        if (i.itemType === 'BILL') return { date: i.due_date, kind: 'CONTA_PAGA', description: i.description, value: i.value || 0 };
        return { date: i.date, kind: 'DESPESA', category: i.category, description: i.description, value: i.value || 0 };
      });
      const csv = buildAccountingCsv(rows, { name: settings?.issuerName, doc: settings?.issuerDoc, period: periodLabel() });
      const stamp = filter === 'MONTH' ? new Date().toISOString().slice(0, 7) : new Date().toISOString().slice(0, 10);
      await saveOrShareFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `control-frete-contador-${stamp}.csv`, 'Planilha para o contador');
    } finally {
      setExporting(false);
    }
  };

  const confirmDelete = () => {
    if (itemToDelete) {
      if (itemToDelete.type === 'INCOME') {
        if ((itemToDelete as any).itemType === 'EXTRA') {
          onDeleteExtraIncome?.(itemToDelete.id);
        } else {
          onDeleteFreight(itemToDelete.id);
        }
      } else {
        // DELETE EXPENSE
        // Note: We don't delete BILLS from history (they are in Payable), but expenses yes.
        // If it's a bill, maybe we shouldn't allow delete here or it deletes the payable?
        // For safety, only allowing deleting expenses. Bills must be reopened in Finance.
        if ((itemToDelete as any).itemType !== 'BILL') {
          onDeleteExpense(itemToDelete.id);
        }
      }
      setItemToDelete(null);
    }
  };

  const getCategoryIcon = (category?: ExpenseCategory) => {
    switch (category) {
      case 'FUEL': return <Fuel className="w-3.5 h-3.5 text-red-500" />;
      case 'MAINTENANCE': return <Wrench className="w-3.5 h-3.5 text-red-500" />;
      case 'TOLL': return <Receipt className="w-3.5 h-3.5 text-red-500" />;
      case 'FOOD': return <Utensils className="w-3.5 h-3.5 text-red-500" />;
      case 'OTHER': return <Tag className="w-3.5 h-3.5 text-red-500" />;
      default: return <ArrowDownCircle className="w-3.5 h-3.5 text-red-500" />;
    }
  };

  return (
    <div className="pb-24 space-y-6 relative">
      <header>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Histórico</h1>
        <div className="flex justify-between items-center">
          <p className="text-slate-500 dark:text-slate-400 text-sm">Extrato completo</p>
          <div className="flex items-center gap-2">
          <button
            onClick={handleExportSpreadsheet}
            disabled={exporting}
            data-testid="exportar-planilha"
            title={isPremium ? 'Baixar planilha do período para o contador' : 'Recurso PRO'}
            className="flex items-center gap-2 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-emerald-100 transition-all border border-emerald-200 dark:border-emerald-800 disabled:opacity-60"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Planilha p/ contador
            {!isPremium && <Lock className="w-3 h-3" />}
          </button>
          {isPremium && (
            <button
              onClick={() => setShowClosure(true)}
              className="flex items-center gap-2 bg-brand/10 text-brand dark:bg-brand-500/20 dark:text-brand-300 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-brand/20 transition-all border border-brand/10 dark:border-brand-500/30"
            >
              <FileText className="w-3.5 h-3.5" />
              Gerar Relatório PDF
            </button>
          )}
          </div>
        </div>
      </header>

      {/* Date Filters */}
      <div className="space-y-3">
        <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setFilter('ALL')}
            className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${filter === 'ALL' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
          >
            Todos
          </button>
          <button
            onClick={() => setFilter('MONTH')}
            className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${filter === 'MONTH' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
          >
            Este Mês
          </button>
          <button
            onClick={() => setFilter('WEEK')}
            className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${filter === 'WEEK' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
          >
            Esta Semana
          </button>
          <button
            onClick={() => setFilter('CUSTOM')}
            className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${filter === 'CUSTOM' ? 'bg-brand text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
          >
            Personalizado
          </button>
        </div>

        {/* Custom Range Inputs */}
        {filter === 'CUSTOM' && (
          <div className="grid grid-cols-2 gap-3 animate-fadeIn bg-slate-100 dark:bg-slate-800/50 p-3 rounded-xl">
            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">De</label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-white outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Até</label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-white outline-none focus:border-brand"
              />
            </div>
          </div>
        )}
      </div>

      {/* Status Filters */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <div className="text-slate-400 p-1">
          <Filter className="w-4 h-4" />
        </div>
        {(['ALL', 'PAID', 'PARTIAL', 'PENDING'] as const).map(s => {
          const labels = { ALL: 'Tudo', PAID: 'Pagos', PARTIAL: 'Parciais', PENDING: 'Pendentes' };
          const isActive = statusFilter === s;
          return (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap border ${isActive
                ? 'bg-slate-800 text-white border-slate-800 dark:bg-white dark:text-slate-900 dark:border-white'
                : 'bg-white text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                }`}
            >
              {labels[s]}
            </button>
          );
        })}
      </div>

      {/* List */}
      <div className="space-y-4">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-400 dark:text-slate-500">
            <div className="bg-slate-100 dark:bg-slate-800 p-4 rounded-full mb-3">
              <CalendarRange className="w-8 h-8 text-slate-300 dark:text-slate-600" />
            </div>
            <p>Nenhum lançamento encontrado.</p>
          </div>
        ) : (
          filteredItems.map((item) => {
            if (item.type === 'INCOME' && (item as any).itemType === 'FREIGHT') {
              const freight = item as Freight;
              const isPaid = freight.status === 'PAID' || !freight.status;
              const isPartial = freight.status === 'PARTIAL';

              return (
                <div key={freight.id} className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm border border-slate-100 dark:border-slate-700 relative overflow-hidden group transition-all duration-300 hover:-translate-y-1 hover:shadow-md animate-fadeIn">
                  <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${isPaid ? 'bg-green-500' : 'bg-yellow-400'}`}></div>
                  <div className="pl-3">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <ArrowUpCircle className={`w-3.5 h-3.5 ${isPaid ? 'text-green-600' : 'text-yellow-600'}`} />
                          <span className={`text-xs font-semibold uppercase tracking-wide ${isPaid ? 'text-green-600' : 'text-yellow-600'}`}>
                            {isPaid ? 'Entrada' : (isPartial ? 'Parcial' : 'Pendente')}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-800 dark:text-white text-lg">{freight.client || 'Cliente Avulso'}</h3>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{formatDate(freight.date)}</p>
                      </div>
                      <div className="text-right flex flex-col items-end">
                        <div className="flex items-center gap-2">
                          <p className="text-xl font-bold text-slate-900 dark:text-white">+{formatCurrency(freight.totalValue)}</p>

                          {/* Edit Button */}
                          <button
                            onClick={() => onEditFreight(freight)}
                            className="p-1.5 text-slate-300 hover:text-brand hover:bg-brand/10 dark:hover:bg-brand-500/20 rounded-lg transition-colors"
                            title="Editar"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {/* Delete Button */}
                          <button
                            onClick={() => setItemToDelete({ id: freight.id, type: 'INCOME' })}
                            className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {!isPaid && (
                          <p className="text-xs text-red-500 font-medium">Falta: {formatCurrency(freight.pendingValue)}</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-lg p-3 grid grid-cols-3 gap-2 text-center relative">
                      <div>
                        <p className="text-[10px] uppercase text-slate-400 font-bold">Empresa</p>
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{formatCurrency(freight.companyValue)}</p>
                      </div>
                      <div className="border-x border-slate-200 dark:border-slate-700">
                        <p className="text-[10px] uppercase text-slate-400 font-bold">Motorista</p>
                        <p className="text-sm font-bold text-blue-600 dark:text-blue-400">{formatCurrency(freight.driverValue)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400 font-bold">Reserva</p>
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{formatCurrency(freight.reserveValue)}</p>
                      </div>

                      {/* Receipt Action - Intercept for FREE */}
                      <button
                        onClick={() => {
                          if (isPremium) {
                            setReceiptFreight(freight);
                          } else {
                            onRequestUpgrade?.();
                          }
                        }}
                        className={`absolute -bottom-2 -right-2 p-2 transition-colors ${isPremium ? 'text-slate-400 hover:text-blue-600' : 'text-slate-300 hover:text-brand'}`}
                        title={isPremium ? "Gerar Recibo" : "Recurso PRO"}
                      >
                        {isPremium ? <Printer className="w-4 h-4" /> : <Printer className="w-4 h-4 opacity-50" />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            } else if ((item as any).itemType === 'EXTRA') {
              const extra = item as ExtraIncome;
              const sourceMap = {
                'COMPANY': 'Empresa',
                'DRIVER': 'Motorista',
                'RESERVE': 'Reserva'
              };
              return (
                <div key={extra.id} className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm border border-slate-100 dark:border-slate-700 relative overflow-hidden group transition-all duration-300 hover:-translate-y-1 hover:shadow-md animate-fadeIn">
                  <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-green-500"></div>
                  <div className="pl-3">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <ArrowUpCircle className="w-3.5 h-3.5 text-green-600" />
                          <span className="text-xs font-semibold uppercase tracking-wide text-green-600">
                            Entrada Extra
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-800 dark:text-white text-lg">{extra.description}</h3>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{formatDate(extra.date)}</p>
                      </div>
                      <div className="text-right flex flex-col items-end">
                        <div className="flex items-center gap-2">
                          <p className="text-xl font-bold text-slate-900 dark:text-white">+{formatCurrency(extra.value)}</p>
                          <button
                            onClick={() => setItemToDelete({ id: extra.id, type: 'INCOME', itemType: 'EXTRA' } as any)}
                            className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="mt-1 inline-block px-2 py-1 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 text-xs font-medium rounded-md">
                      Destino: {sourceMap[extra.source]}
                    </div>
                  </div>
                </div>
              );
            } else {
              // EXPENSE or BILL
              const isBill = (item as any).itemType === 'BILL';
              const expense = item as any;

              const sourceMap: Record<string, string> = {
                'COMPANY': 'Empresa',
                'DRIVER': 'Motorista',
                'RESERVE': 'Reserva'
              };
              const categoryMap: Record<string, string> = {
                'FUEL': 'Combustível',
                'MAINTENANCE': 'Manutenção',
                'TOLL': 'Pedágio',
                'FOOD': 'Alimentação',
                'OTHER': 'Outros'
              };

              return (
                <div key={expense.id} className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm border border-slate-100 dark:border-slate-700 relative overflow-hidden opacity-90 group transition-all duration-300 hover:-translate-y-1 hover:shadow-md animate-fadeIn">
                  <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${isBill ? 'bg-red-400' : 'bg-red-500'}`}></div>
                  <div className="pl-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          {isBill ? <FileText className="w-3.5 h-3.5 text-red-400" /> : getCategoryIcon(expense.category)}
                          <span className={`text-xs font-semibold  uppercase tracking-wide ${isBill ? 'text-red-400' : 'text-red-500'}`}>
                            {isBill ? 'Conta Paga' : (expense.category ? categoryMap[expense.category] : 'Saída')}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-800 dark:text-white text-lg">{expense.description}</h3>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{formatDate(isBill ? expense.due_date : expense.date)}</p>
                      </div>
                      <div className="text-right flex flex-col items-end">
                        <div className="flex items-center gap-2">
                          <p className="text-xl font-bold text-red-600">-{formatCurrency(expense.value)}</p>
                          {!isBill && (
                            <button
                              onClick={() => setItemToDelete({ id: expense.id, type: 'EXPENSE' })}
                              className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {expense.source && (
                      <div className="mt-3 inline-block px-2 py-1 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-xs font-medium rounded-md">
                        Saiu de: {sourceMap[expense.source] || (isBill && expense.payment_source ? sourceMap[expense.payment_source] : 'Caixa')}
                      </div>
                    )}
                  </div>
                </div>
              );
            }
          })
        )}

        {/* Helper for Limited History (Free Plan) */}
        {!isPremium && hiddenOldCount > 0 && (
          <div
            onClick={onRequestUpgrade}
            className="bg-slate-50 dark:bg-slate-900/50 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-6 text-center cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors group"
          >
            <div className="w-12 h-12 bg-slate-200 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
              <CalendarDays className="w-6 h-6 text-slate-400" />
            </div>
            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Histórico Antigo Bloqueado</h3>
            <p className="text-xs text-slate-500 mt-1 mb-3">O plano gratuito mostra só os últimos {FREE_HISTORY_DAYS} dias. {hiddenOldCount} lançamento(s) mais antigo(s) estão guardados e aparecem quando você virar PRO.</p>
            <span className="text-xs font-black text-brand uppercase tracking-widest">Desbloquear Agora</span>
          </div>
        )}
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
          month={filter === 'MONTH' ? new Date().toISOString().substring(0, 7) : undefined}
          customPeriod={
            filter === 'WEEK' ? 'Relatório Semanal' :
              filter === 'CUSTOM' ? `${customStart ? formatDate(customStart) : 'Inicio'} até ${customEnd ? formatDate(customEnd) : 'Hoje'}` :
                filter === 'ALL' ? 'Todo o Período' : undefined
          }
          title={filter === 'MONTH' ? 'Fechamento Mensal' : 'Relatório Personalizado'}
          freights={filteredItems.filter(i => (i as any).itemType === 'FREIGHT') as Freight[]}
          extraIncomes={filteredItems.filter(i => (i as any).itemType === 'EXTRA') as ExtraIncome[]}
          expenses={filteredItems.filter(i => i.type === 'EXPENSE' || (i as any).itemType === 'BILL') as Expense[]}
          settings={settings}
          onClose={() => setShowClosure(false)}
        />
      )}
    </div>
  );
};