import React, { useMemo, useState } from 'react';
import { Freight, Expense, DashboardStats, User, AccountPayable, ExtraIncome, AppSettings, Vehicle, MaintenanceLog, VehicleMaintenancePlan } from '../types';
import { getVehiclesNeedingAttention } from '../utils/vehicleAlerts';
import { formatCurrency, formatDate, getWeekNumber } from '../utils';
import { Card } from './Card';
import { Button } from './Button';
import {
  Zap,
  Calendar,
  TrendingUp,
  Target,
  Plus,
  ArrowRight,
  TrendingDown,
  Calculator,
  Minus,
  Sparkles,
  AlertTriangle,
  X,
  Shield,
  Truck,
  Wrench,
  FileStack,
  ShieldCheck,
  ArrowUpRight,
  Loader2,
  Clock,
  Landmark,
  Handshake,
  CalendarClock
} from 'lucide-react';
import { CardSkeleton } from './Skeleton';
import { useSubscription } from '../hooks/useSubscription';
import { getPlanPrices } from '../utils/blackFriday';
import { isStoreApp } from '../utils/platform';
import { FREE_MONTHLY_FREIGHTS, countFreightsThisMonth } from '../utils/freePlan';
import { motion, AnimatePresence } from 'framer-motion';
import { ProfitHero, MoneyRow, AlertSlot, MonthsChart, LatestFreights, ShortcutGrid, Shortcut } from './Dashboard/HomePanels';
import { profitSummary, receivables, lastMonthsSeries, latestFreights, greeting, firstName } from '../utils/dashboardSummary';
import { FirstStepsCard } from './FirstStepsCard';
import { TrialEndedModal } from './TrialEndedModal';
import { FloatingActions } from './Dashboard/FloatingActions';
import { ProRenewalCard } from './ProRenewalCard';
import { getRenewalState } from '../utils/proRenewal';
import { PushOptInCard } from './PushOptInCard';
import { CheckoutRecoveryCard } from './CheckoutRecoveryCard';
import { RouteEntryCard } from './RouteEntryCard';
import { NewPartnerOfferCard, useNewPartnerOffers } from './NewPartnerOfferCard';
import { partnersV2Enabled } from '../utils/partners';
import type { PushPermission } from '../hooks/usePushNotifications';

interface DashboardProps {
  user: User;
  freights: Freight[];
  expenses: Expense[];
  accountsPayable: AccountPayable[];
  extraIncomes: ExtraIncome[];
  settings: AppSettings;
  vehicles: Vehicle[];
  maintenanceLogs: MaintenanceLog[];
  maintenancePlans: VehicleMaintenancePlan[];
  onAddFreight: () => void;
  onAddExpense: () => void;
  onAddFuel?: () => void;
  onScanDocument?: () => void;
  pushPermission?: PushPermission;
  onActivatePush?: () => Promise<PushPermission>;
  onViewSchedule: () => void;
  onOpenCalculator: () => void;
  onViewGoals: () => void;
  onUpgrade: () => void;
  onViewAgenda: () => void;
  onRequestUpgrade?: () => void;
  onViewClients: () => void;
  onViewFleet: () => void;
  onViewMaintenance: () => void;
  onViewFinancial: () => void;
  onViewPartners: () => void;
  onViewHistory: () => void;
  onOpenAdmin: () => void;
  onOpenRoute?: () => void;
  onAddExtraIncome: (ei: Omit<ExtraIncome, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onDeleteExtraIncome: (id: string) => Promise<void>;
  loading?: boolean;
}

export const Dashboard: React.FC<DashboardProps> = ({ user, freights, expenses, accountsPayable, extraIncomes, settings, vehicles, maintenanceLogs, maintenancePlans, onAddFreight, onAddExpense, onAddFuel, onScanDocument, pushPermission = 'unsupported', onActivatePush, onViewSchedule, onOpenCalculator, onViewGoals, onUpgrade, onViewAgenda, onRequestUpgrade, onViewClients, onViewFleet, onViewMaintenance, onViewFinancial, onViewPartners, onViewHistory, onOpenAdmin, onOpenRoute, onAddExtraIncome, onDeleteExtraIncome, loading }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showBillAlert, setShowBillAlert] = useState(true);
  const [showExtraIncomeModal, setShowExtraIncomeModal] = useState(false);
  const [eiDesc, setEiDesc] = useState('');
  const [eiValue, setEiValue] = useState('');
  const [eiSource, setEiSource] = useState<'COMPANY' | 'DRIVER' | 'RESERVE'>('COMPANY');
  const [showBalanceModal, setShowBalanceModal] = useState(false);


  const vehiclesNeedingAttention = useMemo(
    () => getVehiclesNeedingAttention(vehicles ?? [], maintenancePlans ?? []),
    [vehicles, maintenancePlans]
  );

  const upcomingBills = useMemo(() => {
    if (!accountsPayable) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in3Days = new Date(today);
    in3Days.setDate(today.getDate() + 3);

    return accountsPayable.filter(bill => {
      if (bill.status !== 'aberto') return false;
      const [y, m, d] = bill.due_date.split('-').map(Number);
      const dueDate = new Date(y, m - 1, d);
      dueDate.setHours(0, 0, 0, 0); // normalize
      return dueDate <= in3Days;
    });
  }, [accountsPayable]);

  const stats: DashboardStats = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const currentWeek = getWeekNumber(now);

    let prevMonth = currentMonth - 1;
    let prevYear = currentYear;
    if (prevMonth < 0) {
      prevMonth = 11;
      prevYear = currentYear - 1;
    }

    const incomeStats = freights.reduce((acc, curr) => {
      // Normalizing date to midday (12:00:00) to avoid timezone shifts affecting month/week calculation
      const date = new Date(curr.date + 'T12:00:00');
      const isThisMonth = date.getMonth() === currentMonth && date.getFullYear() === currentYear;
      const isPrevMonth = date.getMonth() === prevMonth && date.getFullYear() === prevYear;
      const isThisWeek = getWeekNumber(date) === currentWeek && date.getFullYear() === currentYear;

      if (isThisMonth) acc.monthTotal += curr.totalValue;
      if (isPrevMonth) acc.previousMonthTotal += curr.totalValue;
      if (isThisWeek) acc.weekTotal += curr.totalValue;

      const received = curr.receivedValue ?? (curr.status === 'PAID' ? curr.totalValue : 0);

      if (isThisMonth) {
        // Handle legacy fields for backward compatibility
        acc.companyMonth += curr.companyValue || 0;
        acc.driverMonth += curr.driverValue || 0;
        acc.reserveMonth += curr.reserveValue || 0;

        // Handle dynamic distribution
        if (curr.distribution && Array.isArray(curr.distribution)) {
          curr.distribution.forEach(dist => {
            acc.distributionMonth[dist.id] = (acc.distributionMonth[dist.id] || 0) + dist.value;
          });
        } else {
          // Fallback for legacy freights without distribution array
          acc.distributionMonth['company'] = (acc.distributionMonth['company'] || 0) + (curr.companyValue || 0);
          acc.distributionMonth['driver'] = (acc.distributionMonth['driver'] || 0) + (curr.driverValue || 0);
          acc.distributionMonth['reserve'] = (acc.distributionMonth['reserve'] || 0) + (curr.reserveValue || 0);
        }

        acc.receivedMonth += received;
      }

      // -- ALL TIME CALCULATIONS --
      acc.allTimeTotal += curr.totalValue;

      if (curr.distribution && Array.isArray(curr.distribution)) {
        curr.distribution.forEach(dist => {
          acc.allTimeDistribution[dist.id] = (acc.allTimeDistribution[dist.id] || 0) + dist.value;
        });
      } else {
        acc.allTimeDistribution['company'] = (acc.allTimeDistribution['company'] || 0) + (curr.companyValue || 0);
        acc.allTimeDistribution['driver'] = (acc.allTimeDistribution['driver'] || 0) + (curr.driverValue || 0);
        acc.allTimeDistribution['reserve'] = (acc.allTimeDistribution['reserve'] || 0) + (curr.reserveValue || 0);
      }

      return acc;
    }, {
      monthTotal: 0,
      weekTotal: 0,
      previousMonthTotal: 0,
      companyMonth: 0,
      driverMonth: 0,
      reserveMonth: 0,
      receivedMonth: 0,
      distributionMonth: {} as Record<string, number>,
      allTimeTotal: 0,
      allTimeDistribution: {} as Record<string, number>
    });

    const expenseStats = expenses.reduce((acc, curr) => {
      const date = new Date(curr.date + 'T12:00:00');
      
      acc.allTimeTotal += curr.value;
      const sourceId = curr.source.toLowerCase();
      acc.allTimeByCategory[sourceId] = (acc.allTimeByCategory[sourceId] || 0) + curr.value;

      if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
        acc.total += curr.value;
        if (curr.source === 'COMPANY') acc.company += curr.value;
        if (curr.source === 'DRIVER') acc.driver += curr.value;
        if (curr.source === 'RESERVE') acc.reserve += curr.value;

        // Map legacy sources to IDs used in distribution
        acc.byCategory[sourceId] = (acc.byCategory[sourceId] || 0) + curr.value;
      }
      return acc;
    }, { total: 0, company: 0, driver: 0, reserve: 0, byCategory: {} as Record<string, number>, allTimeTotal: 0, allTimeByCategory: {} as Record<string, number> });

    const extraStats = extraIncomes.reduce((acc, curr) => {
      const date = new Date(curr.date + 'T12:00:00');

      acc.allTimeTotal += curr.value;
      const sourceId = curr.source.toLowerCase();
      acc.allTimeByCategory[sourceId] = (acc.allTimeByCategory[sourceId] || 0) + curr.value;

      if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
        acc.total += curr.value;
        if (curr.source === 'COMPANY') acc.company += curr.value;
        if (curr.source === 'DRIVER') acc.driver += curr.value;
        if (curr.source === 'RESERVE') acc.reserve += curr.value;

        // Map legacy sources to IDs used in distribution
        acc.byCategory[sourceId] = (acc.byCategory[sourceId] || 0) + curr.value;
      }
      return acc;
    }, { total: 0, company: 0, driver: 0, reserve: 0, byCategory: {} as Record<string, number>, allTimeTotal: 0, allTimeByCategory: {} as Record<string, number> });

    const netProfit = incomeStats.allTimeTotal - expenseStats.allTimeTotal + extraStats.allTimeTotal;
    const netCompany = incomeStats.companyMonth - expenseStats.company + extraStats.company;
    const netDriver = incomeStats.driverMonth - expenseStats.driver + extraStats.driver;
    const netReserve = incomeStats.reserveMonth - expenseStats.reserve + extraStats.reserve;

    // Calculate dynamic net values
    const netDistribution: Record<string, number> = {};

    // Start with all categories from income
    Object.keys(incomeStats.allTimeDistribution).forEach(id => {
      netDistribution[id] = incomeStats.allTimeDistribution[id] - (expenseStats.allTimeByCategory[id] || 0) + (extraStats.allTimeByCategory[id] || 0);
    });

    return {
      monthTotal: incomeStats.monthTotal,
      weekTotal: incomeStats.weekTotal,
      companyMonth: incomeStats.companyMonth,
      driverMonth: incomeStats.driverMonth,
      reserveMonth: incomeStats.reserveMonth,
      receivedMonth: incomeStats.receivedMonth,
      distributionMonth: incomeStats.distributionMonth,
      expenseMonth: expenseStats.total,
      extraMonth: extraStats.total,
      netProfit,
      netCompany,
      netDriver,
      netReserve,
      netDistribution,
      previousMonthTotal: incomeStats.previousMonthTotal
    };
  }, [freights, expenses, extraIncomes]);


  const { isActive, isTrial, daysRemaining, trialEndDate } = useSubscription(user);
  // Dias que faltam do teste grátis (mesma conta do resto do app: 7 dias ou a data salva no perfil).
  const trialDaysRemaining = isTrial ? daysRemaining : 0;
  const freightTotal = useMemo(() => freights.reduce((sum, f) => sum + (f.totalValue || 0), 0), [freights]);
  // Aviso de renovação: PRO perto de vencer, ou vencido há pouco (e sem teste grátis rodando).
  const renewalState = useMemo(() => {
    const s = getRenewalState(user.premiumUntil);
    if (s.kind === 'expired' && isActive) return { kind: 'none' } as const;
    return s;
  }, [user.premiumUntil, isActive]);

  const profit = useMemo(() => profitSummary(freights, expenses, extraIncomes, settings.monthlyGoal), [freights, expenses, extraIncomes, settings.monthlyGoal]);
  const toReceive = useMemo(() => receivables(freights), [freights]);
  const monthsSeries = useMemo(() => lastMonthsSeries(freights, expenses, extraIncomes), [freights, expenses, extraIncomes]);
  const recentFreights = useMemo(() => latestFreights(freights, 3), [freights]);

  // Atalhos: 6 por plano, para fechar 2 linhas de 3 no celular.
  const iconBox = (cls: string, node: React.ReactNode) => <span className={`w-9 h-9 rounded-lg text-white flex items-center justify-center ${cls}`}>{node}</span>;
  const calc: Shortcut = { key: 'calc', label: 'Calculadora', icon: '/assets/dashboard-icons/icon-lucro.webp', onClick: onOpenCalculator };
  const clientes: Shortcut = { key: 'clientes', label: 'Clientes', icon: '/assets/dashboard-icons/icon-clientes.webp', onClick: onViewClients };
  const contas: Shortcut = { key: 'contas', label: 'Contas', icon: '/assets/dashboard-icons/icon-contas.webp', onClick: onViewFinancial };
  const newPartnerOffers = useNewPartnerOffers(user.id, partnersV2Enabled(user.role));
  const parceiros: Shortcut = { key: 'parceiros', label: 'Parceiros', icon: '/assets/dashboard-icons/icon-parceiros.webp', onClick: onViewPartners, badge: newPartnerOffers.items.length };
  const shortcuts: Shortcut[] = isActive
    ? [calc,
      { key: 'frota', label: 'Caminhões', icon: '/assets/dashboard-icons/icon-caminhoes.webp', onClick: onViewFleet },
      { key: 'manut', label: 'Manutenção', icon: '/assets/dashboard-icons/icon-manutencao.webp', onClick: onViewMaintenance, badge: vehiclesNeedingAttention.length },
      clientes, contas, parceiros]
    : [calc,
      { key: 'agenda', label: 'Agenda', icon: iconBox('bg-slate-800', <CalendarClock className="w-5 h-5" />), onClick: onViewSchedule },
      clientes,
      { key: 'metas', label: 'Metas', icon: iconBox('bg-orange-500', <Target className="w-5 h-5" />), onClick: onViewGoals },
      contas, parceiros];

  // Faixa do teste grátis: nos 3 últimos dias fica laranja e mostra o que muda depois.
  const trialBanner = () => {
    const ending = trialDaysRemaining <= 3;
    const title = trialDaysRemaining === 1
      ? 'Último dia do seu teste PRO'
      : ending
        ? `Seu teste PRO acaba em ${trialDaysRemaining} dias`
        : 'Período de Teste Grátis';
    const detail = ending
      ? (freights.length > 0
        ? `Você já controlou ${freights.length} ${freights.length === 1 ? 'frete' : 'fretes'} (${formatCurrency(freightTotal)}). Depois do teste: só ${FREE_MONTHLY_FREIGHTS} fretes por mês e histórico de 30 dias.`
        : `Depois do teste: só ${FREE_MONTHLY_FREIGHTS} fretes por mês e histórico de 30 dias.`)
      : `Você tem ${trialDaysRemaining} dias de acesso PRO liberado.`;
    return (
      <div className={`text-white p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg ${ending ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-orange-500/20' : 'bg-gradient-to-r from-brand to-blue-600 shadow-brand/20'}`}>
        <div className="flex items-center gap-3">
          <div className="bg-white/20 p-2 rounded-xl shrink-0">
            {ending ? <Clock className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-xs font-black uppercase tracking-tight">{title}</p>
            <p className="text-[10px] opacity-90 font-bold">{detail}</p>
          </div>
        </div>
        <button onClick={onUpgrade} className={`bg-white px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors shrink-0 ${ending ? 'text-orange-600' : 'text-brand'}`}>
          {isStoreApp ? 'Conhecer o PRO' : getPlanPrices().blackFriday ? `Black Friday: ${getPlanPrices().annual}` : `Assinar com Desconto (${getPlanPrices().annual})`}
        </button>
      </div>
    );
  };

  const alerts = (
        <AlertSlot>
          {upcomingBills.length > 0 && showBillAlert && (
            <div className="bg-red-500 text-white p-4 rounded-2xl flex items-center justify-between shadow-lg shadow-red-500/20">
              <button onClick={onViewSchedule} className="flex items-center gap-3 text-left">
                <div className="bg-white/20 p-2 rounded-xl">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-tight">
                    {upcomingBills.length === 1 ? `${upcomingBills[0].description} vence logo` : 'Contas próximas do vencimento'}
                  </p>
                  <p className="text-[11px] opacity-90 font-bold">
                    {upcomingBills.length === 1 ? `${formatCurrency(upcomingBills[0].value)} · vence ${formatDate(upcomingBills[0].due_date)}` : `${upcomingBills.length} contas para os próximos 3 dias`}
                  </p>
                </div>
              </button>
              <button onClick={() => setShowBillAlert(false)} className="bg-white/10 p-1.5 rounded-lg hover:bg-white/20" aria-label="Fechar aviso">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {!isStoreApp && <CheckoutRecoveryCard userId={user.id} isPro={!!user.isPremium} onFinish={onUpgrade} />}
          <ProRenewalCard state={renewalState} onRenew={onUpgrade} />
          {isTrial && trialDaysRemaining > 0 && trialDaysRemaining <= 3 && trialBanner()}
          <FirstStepsCard
            hasFreight={freights.length > 0}
            hasExpense={expenses.length > 0}
            trialDaysRemaining={trialDaysRemaining}
            onAddFreight={onAddFreight}
            onAddExpense={onAddExpense}
          />
          {onActivatePush && <PushOptInCard permission={pushPermission} freightCount={freights.length} onActivate={onActivatePush} />}
          <NewPartnerOfferCard items={newPartnerOffers.items} onDismiss={newPartnerOffers.dismissAll} onOpen={onViewPartners} />
          {isTrial && trialDaysRemaining > 3 && trialBanner()}
        </AlertSlot>
  );

  return (
    <div className="pb-32 space-y-5 animate-fadeIn">
      {/* Fim do teste PRO (aparece uma vez) */}
      {!loading && !isActive && (
        <TrialEndedModal
          trialEndDate={trialEndDate}
          freightCount={freights.length}
          freightTotal={freightTotal}
          onUpgrade={onUpgrade}
          onAddFreight={onAddFreight}
        />
      )}
      {/* Topo: saudação, data e plano */}
      <header className="flex justify-between items-center pt-1">
        <div>
          <h1 className="text-xl font-black text-slate-800 dark:text-white tracking-tight" data-testid="saudacao">
            {greeting()}{firstName(user.name) ? `, ${firstName(user.name)}` : ''}
          </h1>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 first-letter:uppercase">
            {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user.role === 'admin' && (
            <button onClick={onOpenAdmin} className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-[10px] font-black uppercase tracking-widest border border-slate-700">
              Admin
            </button>
          )}
          {isActive ? (
            <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              {isTrial ? 'Teste PRO' : 'PRO'}
            </span>
          ) : (
            <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Grátis</span>
          )}
        </div>
      </header>

      {/* Conta nova: primeiros passos antes dos números zerados */}
      {!loading && freights.length === 0 && alerts}

      {/* Lucro do mês */}
      {loading ? <CardSkeleton /> : (
        <ProfitHero s={profit} goal={settings.monthlyGoal} onViewGoals={onViewGoals} onOpenClosure={onViewHistory} />
      )}

      {/* Entregas porta a porta (PRO Rotas) */}
      {!loading && onOpenRoute && <RouteEntryCard userId={user.id} onOpen={onOpenRoute} />}

      {/* Avisos: só o mais urgente aparece; os outros ficam em "mais avisos" */}
      {!loading && freights.length > 0 && alerts}

      {/* Plano gratuito: o único lembrete do PRO */}
      {!isActive && (() => {
        const used = Math.min(countFreightsThisMonth(freights), FREE_MONTHLY_FREIGHTS);
        const full = used >= FREE_MONTHLY_FREIGHTS;
        return (
          <div data-testid="contador-gratis" className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${full ? 'bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800' : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'}`}>
            <div className="flex-1">
              <p className="text-xs font-black uppercase tracking-tight text-slate-700 dark:text-slate-200">
                Plano gratuito: {used} de {FREE_MONTHLY_FREIGHTS} fretes este mês
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${full ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${(used / FREE_MONTHLY_FREIGHTS) * 100}%` }} />
              </div>
              {full && <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 mt-1.5">Limite do mês atingido. Vire PRO para lançar fretes ilimitados.</p>}
            </div>
            <button onClick={onUpgrade} className="bg-brand text-white px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest shrink-0">
              {getPlanPrices().blackFriday ? 'Black Friday' : 'Virar PRO'}
            </button>
          </div>
        );
      })()}

      {/* A receber e saldo total */}
      {!loading && (
        <MoneyRow toReceive={toReceive} balance={stats.netProfit} onViewReceivables={onViewSchedule} onOpenBalance={() => setShowBalanceModal(true)} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
        {/* Últimos 6 meses */}
        {!loading && <MonthsChart data={monthsSeries} onOpenClosure={onViewHistory} />}
        {/* Últimos fretes */}
        {!loading && <LatestFreights freights={recentFreights} onViewAll={onViewHistory} onAddFreight={onAddFreight} />}
      </div>

      {/* Atalhos */}
      <ShortcutGrid items={shortcuts} />

      {/* Entradas extras: só aparece quando existe alguma */}
      {extraIncomes.length > 0 && (
        <Card className="!p-4 sm:!p-5">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-[0.12em]">Entradas extras</h3>
            <button onClick={() => setShowExtraIncomeModal(true)} aria-label="Nova entrada extra"><Plus className="w-4 h-4 text-slate-400 hover:text-brand" /></button>
          </div>
          <div className="space-y-3">
            {extraIncomes.slice(0, 3).map(ei => (
              <div key={ei.id} className="flex justify-between items-center group">
                <div>
                  <p className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">{ei.description}</p>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{formatDate(ei.date)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-black text-emerald-500">+{formatCurrency(ei.value)}</p>
                  <button onClick={() => onDeleteExtraIncome(ei.id)} className="p-1 text-slate-300 hover:text-red-500" aria-label="Apagar entrada extra">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {showExtraIncomeModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <Card className="w-full max-w-sm space-y-4 animate-slideUp">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Nova Entrada Extra</h2>
              <button onClick={() => setShowExtraIncomeModal(false)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Descrição</label>
                <input
                  type="text" value={eiDesc} onChange={e => setEiDesc(e.target.value)}
                  placeholder="Ex: Reembolso de Pedágio"
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Valor (R$)</label>
                <input
                  type="number" value={eiValue} onChange={e => setEiValue(e.target.value)}
                  placeholder="0,00"
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Destino do Saldo</label>
                <select
                  value={eiSource} onChange={e => setEiSource(e.target.value as any)}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                >
                  <option value="COMPANY">Saldo Empresa</option>
                  <option value="DRIVER">Saldo Motorista</option>
                  <option value="RESERVE">Saldo Reserva</option>
                </select>
              </div>
              <Button fullWidth onClick={async () => {
                if (!eiDesc || !eiValue) return;
                await onAddExtraIncome({
                  description: eiDesc,
                  value: parseFloat(eiValue),
                  source: eiSource,
                  date: new Date().toISOString().split('T')[0]
                });
                setShowExtraIncomeModal(false);
                setEiDesc('');
                setEiValue('');
              }}>
                Confirmar Entrada
              </Button>
            </div>
          </Card>
        </div>
      )}

      {showBalanceModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-sm"
          >
            <Card className="space-y-6 p-6">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Composição do Saldo</h2>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Mês Atual ({new Date().toLocaleDateString('pt-BR', { month: 'long' })})</p>
                </div>
                <button onClick={() => setShowBalanceModal(false)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-400 hover:text-slate-600 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {Object.entries(stats.netDistribution).map(([id, value], idx) => {
                  const category = (settings.customPercentages || []).find(cp => cp.id === id) ||
                    (id === 'company' ? { label: 'Empresa' } :
                      id === 'driver' ? { label: 'Motorista' } :
                        id === 'reserve' ? { label: 'Reserva' } : { label: id });

                  const colors = ['bg-brand', 'bg-emerald-500', 'bg-amber-500', 'bg-blue-500', 'bg-purple-500', 'bg-pink-500'];
                  const colorClass = colors[idx % colors.length];

                  return (
                    <div key={id} className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{category.label}</span>
                        <span className={`text-sm font-black ${value >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                          {formatCurrency(value)}
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                        <div className={`${colorClass} h-full`} style={{ width: `${Math.max(0, Math.min(100, (value / (Math.abs(stats.netProfit) || 1)) * 100))}%` }}></div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-xs font-black text-slate-800 dark:text-white uppercase">Total Líquido</span>
                <span className={`text-lg font-black ${stats.netProfit >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {formatCurrency(stats.netProfit)}
                </span>
              </div>

              <Button fullWidth onClick={() => setShowBalanceModal(false)}>
                Fechar Detalhes
              </Button>
            </Card>
          </motion.div>
        </div>
      )}

      {/* Floating Action Button (FAB) and Backdrop */}
      <FloatingActions
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
        onAddFreight={onAddFreight}
        onAddExpense={onAddExpense}
        onAddExtraIncome={() => setShowExtraIncomeModal(true)}
        onAddFuel={onAddFuel}
        onScanDocument={onScanDocument}
      />
    </div>
  );
};