import React, { useMemo, useState } from 'react';
import { Freight, AccountPayable, Client } from '../types';
import { buildCollectionMessage, buildWhatsAppLink, findClientPhone } from '../utils/collection';
import { formatCurrency, formatDate } from '../utils';
import { cashflow, dueLabel, groupByDue, openValue, GROUP_TITLE, DueGroup } from '../utils/finance';

const shortBRL = (v: number) => formatCurrency(v).replace(/,00$/, '');
import { Card } from './Card';
import { Button } from './Button';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  CalendarClock,
  CheckCircle,
  AlertTriangle,
  Clock,
  Loader2,
  ArrowRight,
  Search,
  Wallet,
  CalendarDays,
  Plus,
  Trash2,
  FileText,
  X,
  CreditCard,
  Circle,
  Pencil,
  Briefcase,
  Truck,
  MessageCircle
} from 'lucide-react';

interface ScheduleProps {
  freights: Freight[];
  onReceivePayment: (freightId: string) => Promise<void>;
  accountsPayable: AccountPayable[];
  onAddAccountPayable: (acc: Omit<AccountPayable, 'id' | 'user_id'>) => Promise<void>;
  onDeleteAccountPayable: (id: string) => Promise<void>;
  onUpdateAccountPayable: (acc: AccountPayable) => Promise<void>;
  onToggleAccountPayableStatus: (acc: AccountPayable, source?: string) => Promise<void>;
  clients?: Client[];
  issuerName?: string;
}

type FilterStatus = 'ALL' | 'OVERDUE' | 'SOON' | 'FUTURE';

export const Schedule: React.FC<ScheduleProps> = ({
  freights,
  onReceivePayment,
  accountsPayable,
  onAddAccountPayable,
  onDeleteAccountPayable,
  onUpdateAccountPayable,
  onToggleAccountPayableStatus,
  clients = [],
  issuerName
}) => {
  const { error: toastError } = useToast();
  const confirmDialog = useConfirm();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'RECEIVABLES' | 'PAYABLES'>('RECEIVABLES');
  const [activeFilter, setActiveFilter] = useState<FilterStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Add Bill Modal State
  const [showAddBillModal, setShowAddBillModal] = useState(false);
  const [newBillDesc, setNewBillDesc] = useState('');
  const [newBillValue, setNewBillValue] = useState('');
  const [newBillDate, setNewBillDate] = useState('');
  const [newBillRecurrence, setNewBillRecurrence] = useState<'unica' | 'mensal' | 'semanal'>('unica');

  // Edit Bill State
  const [editingBill, setEditingBill] = useState<AccountPayable | null>(null);
  const [payingBill, setPayingBill] = useState<AccountPayable | null>(null);
  const [showSourceModal, setShowSourceModal] = useState(false);

  const getDaysUntilDue = (dueDateStr?: string) => {
    if (!dueDateStr) return 999;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [y, m, d] = dueDateStr.split('-').map(Number);
    const due = new Date(y, m - 1, d);
    due.setHours(0, 0, 0, 0);

    const diffTime = due.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBillDesc || !newBillValue || !newBillDate) return;

    if (editingBill) {
      await onUpdateAccountPayable({
        ...editingBill,
        description: newBillDesc,
        value: parseFloat(newBillValue),
        due_date: newBillDate,
        recurrence: newBillRecurrence
      });
      setEditingBill(null);
    } else {
      await onAddAccountPayable({
        description: newBillDesc,
        value: parseFloat(newBillValue),
        due_date: newBillDate,
        status: 'aberto',
        recurrence: newBillRecurrence
      });
    }

    setShowAddBillModal(false);
    setNewBillDesc('');
    setNewBillValue('');
    setNewBillDate('');
    setNewBillRecurrence('unica');
  };

  const handleEditBill = (bill: AccountPayable) => {
    setEditingBill(bill);
    setNewBillDesc(bill.description);
    setNewBillValue(bill.value.toString());
    setNewBillDate(bill.due_date);
    setNewBillRecurrence(bill.recurrence);
    setShowAddBillModal(true);
  };

  const allPending = useMemo(() => {
    return freights
      .filter(f => f.status !== 'PAID' && (f.pendingValue > 0 || f.receivedValue === 0))
      .sort((a, b) => {
        const dateA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const dateB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        return dateA - dateB;
      });
  }, [freights]);

  const filteredItems = useMemo(() => {
    return allPending.filter(item => {
      const days = getDaysUntilDue(item.dueDate);
      const matchesSearch = item.client?.toLowerCase().includes(searchTerm.toLowerCase());

      let matchesFilter = true;
      if (activeFilter === 'OVERDUE') matchesFilter = days < 0;
      if (activeFilter === 'SOON') matchesFilter = days >= 0 && days <= 3;
      if (activeFilter === 'FUTURE') matchesFilter = days > 3;

      return matchesSearch && matchesFilter;
    });
  }, [allPending, activeFilter, searchTerm]);

  const stats = useMemo(() => {
    const total = allPending.reduce((acc, curr) => acc + curr.pendingValue, 0);
    const overdue = allPending.filter(i => getDaysUntilDue(i.dueDate) < 0).reduce((acc, curr) => acc + curr.pendingValue, 0);
    return { total, overdue };
  }, [allPending]);

  // Payables Logic
  const sortedBills = useMemo(() => {
    if (!accountsPayable) return [];
    return accountsPayable.sort((a, b) => {
      // Sort by status (open first), then date
      if (a.status !== b.status) return a.status === 'aberto' ? -1 : 1;
      return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    });
  }, [accountsPayable]);

  const payableStats = useMemo(() => {
    if (!accountsPayable) return { total: 0, overdue: 0 };
    const openBills = accountsPayable.filter(b => b.status === 'aberto');
    const total = openBills.reduce((acc, curr) => acc + curr.value, 0);
    const overdue = openBills.filter(b => getDaysUntilDue(b.due_date) < 0).reduce((acc, curr) => acc + curr.value, 0);
    return { total, overdue };
  }, [accountsPayable]);

  const filteredBills = useMemo(() => {
    return sortedBills.filter(bill => {
      const matchesSearch = bill.description.toLowerCase().includes(searchTerm.toLowerCase());
      let matchesFilter = true;
      // Reuse filter logic if desired, or simplify for bills
      if (activeFilter === 'OVERDUE') matchesFilter = bill.status === 'aberto' && getDaysUntilDue(bill.due_date) < 0;
      // For bills, 'ALL' shows pending and paid. Maybe split?
      return matchesSearch && matchesFilter;
    });
  }, [sortedBills, searchTerm, activeFilter]);

  const handleConfirm = async (id: string, value: number) => {
    if (await confirmDialog(`Confirmar recebimento de ${formatCurrency(value)}?`)) {
      try {
        setConfirmingId(id);
        await onReceivePayment(id);
      } catch (error) {
        console.error("Erro ao confirmar:", error);
        toastError("Não foi possível confirmar. Tente novamente.");
      } finally {
        setConfirmingId(null);
      }
    }
  };

  // Linhas agrupadas por prazo (Atrasados / Próximos 7 dias / Mais pra frente).
  const searchedReceivables = useMemo(
    () => allPending.filter(i => (i.client || '').toLowerCase().includes(searchTerm.toLowerCase())),
    [allPending, searchTerm]
  );
  const receivableGroups = useMemo(
    () => groupByDue(searchedReceivables, f => f.dueDate, f => openValue(f)),
    [searchedReceivables]
  );
  const searchedBills = useMemo(
    () => (accountsPayable || []).filter(b => b.description.toLowerCase().includes(searchTerm.toLowerCase())),
    [accountsPayable, searchTerm]
  );
  const billGroups = useMemo(
    () => groupByDue(searchedBills.filter(b => b.status === 'aberto'), b => b.due_date, b => b.value),
    [searchedBills]
  );
  const paidBills = useMemo(
    () => searchedBills.filter(b => b.status !== 'aberto').sort((x, y) => y.due_date.localeCompare(x.due_date)).slice(0, 10),
    [searchedBills]
  );
  const flow = useMemo(() => cashflow(freights, accountsPayable || []), [freights, accountsPayable]);
  const openBillsCount = (accountsPayable || []).filter(b => b.status === 'aberto').length;
  const [showPaid, setShowPaid] = useState(false);

  const groupTitle = (key: DueGroup, count: number, total: number) => (
    <div className="flex justify-between items-baseline px-1 mb-2">
      <h2 className={`text-[11px] font-black uppercase tracking-[0.12em] ${key === 'late' ? 'text-red-500' : key === 'soon' ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>
        {GROUP_TITLE[key]} ({count})
      </h2>
      <span className={`text-sm font-black tabular-nums ${key === 'late' ? 'text-red-500' : key === 'soon' ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>{shortBRL(total)}</span>
    </div>
  );
  const dueClass = (key: DueGroup) => key === 'late' ? 'text-red-500' : key === 'soon' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400';
  const dotClass = (key: DueGroup) => key === 'late' ? 'bg-red-500' : key === 'soon' ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600';
  const listBox = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden';
  const routeOf = (f: Freight) => f.origin && f.destination ? `${f.origin.split(',')[0]} → ${f.destination.split(',')[0]}` : '';

  return (
    <div className="pb-24 space-y-5 animate-fadeIn">
      {/* Topo */}
      <header className="px-1 pt-2">
        <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100 tracking-tight">Contas</h1>
        <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.16em] mt-0.5">O que entra e o que sai</p>
      </header>

      {/* Próximos 30 dias */}
      <div data-testid="proximos-30-dias" className="mx-1 rounded-3xl p-5 text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-xl shadow-blue-900/20">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-blue-300">Próximos 30 dias</p>
        <div className="grid grid-cols-3 gap-2 mt-3">
          <div className="bg-white/10 rounded-xl px-3 py-2.5 min-w-0">
            <p className="text-[11px] font-bold text-blue-100/80">Entra</p>
            <p className="text-sm sm:text-base font-black text-emerald-300 truncate">{shortBRL(flow.entra)}</p>
          </div>
          <div className="bg-white/10 rounded-xl px-3 py-2.5 min-w-0">
            <p className="text-[11px] font-bold text-blue-100/80">Sai</p>
            <p className="text-sm sm:text-base font-black text-red-300 truncate">{shortBRL(flow.sai)}</p>
          </div>
          <div className="bg-white/10 rounded-xl px-3 py-2.5 min-w-0">
            <p className="text-[11px] font-bold text-blue-100/80">Sobra</p>
            <p className={`text-sm sm:text-base font-black truncate ${flow.sobra < 0 ? 'text-red-300' : ''}`}>{shortBRL(flow.sobra)}</p>
          </div>
        </div>
        {(stats.overdue > 0 || payableStats.overdue > 0) && (
          <p className="text-[11px] font-bold text-blue-100/80 mt-3">
            {stats.overdue > 0 && <>Atrasado para receber: <b className="text-white">{shortBRL(stats.overdue)}</b></>}
            {stats.overdue > 0 && payableStats.overdue > 0 && ' · '}
            {payableStats.overdue > 0 && <>Atrasado para pagar: <b className="text-white">{shortBRL(payableStats.overdue)}</b></>}
          </p>
        )}
      </div>

      {/* Abas */}
      <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mx-1" role="tablist">
        <button
          onClick={() => { setActiveTab('RECEIVABLES'); setSearchTerm(''); }}
          className={`flex-1 py-2.5 text-sm font-extrabold rounded-lg transition-all ${activeTab === 'RECEIVABLES' ? 'bg-white dark:bg-slate-700 shadow text-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
        >
          A receber · {allPending.length}
        </button>
        <button
          onClick={() => { setActiveTab('PAYABLES'); setSearchTerm(''); }}
          className={`flex-1 py-2.5 text-sm font-extrabold rounded-lg transition-all ${activeTab === 'PAYABLES' ? 'bg-white dark:bg-slate-700 shadow text-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
        >
          A pagar · {openBillsCount}
        </button>
      </div>

      {/* Busca e nova conta */}
      <div className="px-1 flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={activeTab === 'RECEIVABLES' ? 'Buscar cliente' : 'Buscar conta'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl outline-none text-sm font-medium text-slate-800 dark:text-white placeholder-slate-400"
          />
        </div>
        {activeTab === 'PAYABLES' && (
          <Button onClick={() => setShowAddBillModal(true)} className="flex items-center gap-1.5 px-4 py-3 rounded-2xl text-[11px] font-black uppercase tracking-wider shrink-0">
            <Plus className="w-4 h-4" /> Nova conta
          </Button>
        )}
      </div>

      {/* Listas */}
      <div className="space-y-5 px-1">
        {activeTab === 'RECEIVABLES' ? (
          receivableGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <CheckCircle className="w-10 h-10 text-emerald-400 mb-3" />
              <p className="font-extrabold text-sm text-slate-600 dark:text-slate-300">{searchTerm ? 'Nenhum cliente encontrado' : 'Nada para receber'}</p>
              {!searchTerm && <p className="text-xs font-bold text-slate-400 mt-1">Todos os fretes estão pagos.</p>}
            </div>
          ) : receivableGroups.map(g => (
            <section key={g.key} data-testid={`grupo-receber-${g.key}`}>
              {groupTitle(g.key, g.items.length, g.total)}
              <div className={listBox}>
                {g.items.map(item => {
                  const days = getDaysUntilDue(item.dueDate);
                  const isConfirming = confirmingId === item.id;
                  const partial = (item.receivedValue || 0) > 0;
                  const route = routeOf(item);
                  return (
                    <div key={item.id} data-testid="linha-receber" className={`flex gap-3 p-3.5 ${isConfirming ? 'opacity-50' : ''}`}>
                      <i className={`w-2 h-2 rounded-full mt-2 shrink-0 ${dotClass(g.key)}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white truncate">{item.client || 'Cliente avulso'}</p>
                        <p className="text-[11.5px] font-bold text-slate-400 leading-snug">
                          {route && <>{route} · </>}frete {item.date.slice(8, 10)}/{item.date.slice(5, 7)}
                          {partial && <> · já recebeu {shortBRL(item.receivedValue)} de {shortBRL(item.totalValue)}</>}
                        </p>
                        {partial && (
                          <div className="h-1 mt-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, (item.receivedValue / item.totalValue) * 100)}%` }} />
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-black text-slate-800 dark:text-white tabular-nums">{shortBRL(openValue(item))}</p>
                        <p className={`text-[11px] font-extrabold ${dueClass(g.key)}`}>{dueLabel(item.dueDate)}</p>
                        <div className="flex gap-1.5 justify-end mt-2">
                          <button
                            type="button"
                            onClick={() => window.open(buildWhatsAppLink(findClientPhone(item.client, clients), buildCollectionMessage(item, days, issuerName)), '_blank')}
                            data-testid="cobrar-whatsapp"
                            title={findClientPhone(item.client, clients) ? 'Abrir o WhatsApp do cliente com a cobrança pronta' : 'Cliente sem telefone: o WhatsApp abre para você escolher o contato'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                          >
                            <MessageCircle className="w-3 h-3" /> Cobrar
                          </button>
                          <button
                            type="button"
                            disabled={isConfirming}
                            onClick={() => handleConfirm(item.id, openValue(item))}
                            data-testid="recebi"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase bg-slate-900 text-white dark:bg-blue-600"
                          >
                            {isConfirming ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Recebi'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        ) : (
          <>
            {billGroups.length === 0 && paidBills.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <FileText className="w-10 h-10 text-slate-300 mb-3" />
                <p className="font-extrabold text-sm text-slate-600 dark:text-slate-300">{searchTerm ? 'Nenhuma conta encontrada' : 'Nenhuma conta para pagar'}</p>
                {!searchTerm && <p className="text-xs font-bold text-slate-400 mt-1">Cadastre parcelas, seguro e outras contas para ver o que sai.</p>}
              </div>
            ) : billGroups.length === 0 ? (
              <p className="text-center text-sm font-extrabold text-emerald-600 dark:text-emerald-400 py-6">Tudo pago por aqui.</p>
            ) : billGroups.map(g => (
              <section key={g.key} data-testid={`grupo-pagar-${g.key}`}>
                {groupTitle(g.key, g.items.length, g.total)}
                <div className={listBox}>
                  {g.items.map(bill => (
                    <div key={bill.id} data-testid="linha-pagar" className="flex gap-3 p-3.5">
                      <i className={`w-2 h-2 rounded-full mt-2 shrink-0 ${dotClass(g.key)}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white truncate">{bill.description}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {bill.recurrence !== 'unica' && (
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">{bill.recurrence}</span>
                          )}
                          <button onClick={() => handleEditBill(bill)} className="p-1 text-slate-400 hover:text-brand" aria-label="Editar conta"><Pencil className="w-3.5 h-3.5" /></button>
                          <button onClick={() => onDeleteAccountPayable(bill.id)} className="p-1 text-slate-400 hover:text-red-500" aria-label="Apagar conta"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-black text-slate-800 dark:text-white tabular-nums">{shortBRL(bill.value)}</p>
                        <p className={`text-[11px] font-extrabold ${dueClass(g.key)}`}>{dueLabel(bill.due_date)}</p>
                        <button
                          type="button"
                          onClick={() => { setPayingBill(bill); setShowSourceModal(true); }}
                          data-testid="paguei"
                          className="mt-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase bg-emerald-600 text-white"
                        >
                          Paguei <CheckCircle className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}

            {paidBills.length > 0 && (
              <section>
                <button onClick={() => setShowPaid(v => !v)} className="w-full flex justify-between items-center px-1 mb-2 text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">
                  <span>Pagas ({paidBills.length})</span>
                  <span>{showPaid ? 'Esconder' : 'Mostrar'}</span>
                </button>
                {showPaid && (
                  <div className={listBox}>
                    {paidBills.map(bill => (
                      <div key={bill.id} className="flex items-center gap-3 p-3.5 opacity-70">
                        <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-600 dark:text-slate-300 truncate">{bill.description}</p>
                          <p className="text-[11px] font-bold text-slate-400">vencimento {bill.due_date.slice(8, 10)}/{bill.due_date.slice(5, 7)}</p>
                        </div>
                        <p className="text-sm font-black text-slate-500 tabular-nums">{shortBRL(bill.value)}</p>
                        <button onClick={() => onToggleAccountPayableStatus(bill)} className="text-[10px] font-black uppercase text-slate-400 hover:text-brand px-1">Reabrir</button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* Add Bill Modal */}
      {showAddBillModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl animate-slideUp relative">
            <button
              onClick={() => {
                setShowAddBillModal(false);
                setEditingBill(null);
                setNewBillDesc('');
                setNewBillValue('');
                setNewBillDate('');
                setNewBillRecurrence('unica');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="mb-6">
              <div className="w-12 h-12 bg-red-50 dark:bg-red-900/20 rounded-2xl flex items-center justify-center text-red-500 mb-3">
                <CreditCard className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-white">{editingBill ? 'Editar Conta' : 'Nova Conta'}</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">{editingBill ? 'Atualize as informações da conta.' : 'Adicione uma conta a pagar ao seu controle.'}</p>
            </div>

            <form onSubmit={handleSaveBill} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Descrição</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newBillDesc}
                  onChange={(e) => setNewBillDesc(e.target.value)}
                  className="w-full p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-500/10 transition-all font-medium text-slate-800 dark:text-white"
                  placeholder="Ex: Aluguel, Parcela Caminhão"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newBillValue}
                    onChange={(e) => setNewBillValue(e.target.value)}
                    className="w-full p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-500/10 transition-all font-medium text-slate-800 dark:text-white"
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Vencimento</label>
                  <input
                    type="date"
                    required
                    value={newBillDate}
                    onChange={(e) => setNewBillDate(e.target.value)}
                    className="w-full p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-500/10 transition-all font-medium text-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Recorrência</label>
                <div className="grid grid-cols-3 gap-2">
                  {['unica', 'mensal', 'semanal'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setNewBillRecurrence(r as any)}
                      className={`py-2 text-xs font-bold uppercase rounded-xl border transition-all ${newBillRecurrence === r
                        ? 'bg-red-500 text-white border-red-500'
                        : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-100 dark:border-slate-700 hover:bg-slate-50'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <Button type="submit" fullWidth className="bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/20 h-12 text-sm">
                  {editingBill ? 'ATUALIZAR CONTA' : 'CADASTRAR CONTA'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Source Selection Modal */}
      {showSourceModal && payingBill && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-[2rem] p-6 shadow-2xl animate-slideUp relative">
            <button
              onClick={() => {
                setShowSourceModal(false);
                setPayingBill(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="mb-6">
              <div className="w-12 h-12 bg-green-50 dark:bg-green-900/20 rounded-2xl flex items-center justify-center text-accent-success mb-3">
                <Wallet className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-white text-center">Descontar de onde?</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center mt-2">Selecione a origem para o pagamento de <span className="font-bold">{formatCurrency(payingBill.value)}</span></p>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {[
                { id: 'COMPANY', label: 'EMPRESA', icon: Briefcase, color: 'text-blue-500', bg: 'bg-blue-50' },
                { id: 'DRIVER', label: 'MOTORISTA', icon: Truck, color: 'text-orange-500', bg: 'bg-orange-50' },
                { id: 'RESERVE', label: 'RESERVA', icon: Wallet, color: 'text-purple-500', bg: 'bg-purple-50' }
              ].map((src) => (
                <button
                  key={src.id}
                  onClick={async () => {
                    await onToggleAccountPayableStatus(payingBill, src.id);
                    setShowSourceModal(false);
                    setPayingBill(null);
                  }}
                  className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-700 hover:border-brand-secondary hover:ring-4 hover:ring-brand-secondary/10 transition-all group text-left"
                >
                  <div className="flex items-center gap-4">
                    <div className={`${src.bg} p-3 rounded-xl dark:bg-slate-800`}>
                      <src.icon className={`w-5 h-5 ${src.color}`} />
                    </div>
                    <div>
                      <span className="block font-bold text-slate-800 dark:text-white uppercase tracking-wider">{src.label}</span>
                      <span className="text-[10px] text-slate-400 uppercase font-medium tracking-tight">Utilizar saldo da {src.label.toLowerCase()}</span>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-brand-secondary group-hover:translate-x-1 transition-all" />
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setShowSourceModal(false);
                setPayingBill(null);
              }}
              className="w-full mt-6 py-4 text-xs font-bold text-slate-400 uppercase tracking-widest hover:text-slate-600 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};